/**
 * Garde-fou « emplacement à remplacer » (ADR 008 §19, spec Phase 3 §12 bis.3) : fonctions pures, importables côté
 * client (liste des problèmes de l'éditeur, `draftIssues`) et côté serveur (`launchIssues`, arbitre). Mêmes messages
 * des deux côtés. S'applique à toute Campagne ; bloque le lancement, jamais l'e-mail de test ni l'enregistrement.
 */
import type { EmailContent, EmailSpan } from "@/server/schemas/email-content";

/** Zone concernée : l'interface en déduit le champ à corriger (objet, texte d'aperçu ou blocs). */
export type PlaceholderZone = "subject" | "previewText" | "content" | "links";
export type PlaceholderIssue = { zone: PlaceholderZone; message: string };

/** Emplacements cités au plus dans un message, puis « … ». */
const MAX_LISTED = 3;
/** Messages de lien au plus, puis « Et N autres liens à remplacer. ». */
const MAX_LINK_MESSAGES = 3;
const LINK_TEXT_MAX = 40;

const LETTER = /\p{L}/u;

/**
 * `[`, 1 à 200 caractères sans `[`, `]` ni retour à la ligne, `]`, retenu seulement s'il contient une lettre
 * (`[1]`, `[]`, `[ ]` ignorés). Dédoublonné, dans l'ordre du texte, crochets compris.
 */
export function findPlaceholders(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/\[([^[\]\r\n]{1,200})\]/gu)) {
    const inner = match[1] ?? "";
    if (LETTER.test(inner) && !found.includes(match[0])) found.push(match[0]);
  }
  return found;
}

/** Lien à remplacer : hôte en `.invalid` (domaine réservé, RFC 2606 / 6761). URL illisible : faux (refusée ailleurs). */
export function isPlaceholderUrl(url: string): boolean {
  try {
    const host = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
    return host.endsWith(".invalid");
  } catch {
    return false;
  }
}

/** Empans de texte mis bout à bout (une variable compte pour une chaîne vide). */
function joinSpans(spans: readonly EmailSpan[]): string {
  return spans.map((span) => ("variable" in span ? "" : span.text)).join("");
}

/** Textes analysés du contenu, dans l'ordre du document (une entrée par titre, paragraphe, puce, libellé). */
function contentTexts(content: EmailContent): string[] {
  const texts = [content.firstNameFallback];
  for (const block of content.blocks) {
    if (block.type === "heading") texts.push(block.text);
    else if (block.type === "button") texts.push(block.label);
    else if (block.type === "text") {
      for (const item of block.items) {
        if (item.kind === "paragraph") texts.push(joinSpans(item.spans));
        else for (const bullet of item.items) texts.push(joinSpans(bullet));
      }
    }
  }
  return texts;
}

function uniqueInOrder(lists: string[][]): string[] {
  const result: string[] = [];
  for (const list of lists) for (const item of list) if (!result.includes(item)) result.push(item);
  return result;
}

/** « L'objet contient un emplacement à remplacer : [mois]. » / « … 5 emplacements à remplacer : [a], [b], [c]… » */
function placeholderMessage(subjectOfSentence: string, placeholders: string[]): string {
  const listed = placeholders.slice(0, MAX_LISTED).join(", ");
  const end = placeholders.length > MAX_LISTED ? "…" : ".";
  const count =
    placeholders.length === 1 ? "un emplacement à remplacer" : `${placeholders.length} emplacements à remplacer`;
  return `${subjectOfSentence} contient ${count} : ${listed}${end}`;
}

function truncate(value: string, max: number): string {
  const trimmed = value.trim();
  return trimmed.length > max ? `${trimmed.slice(0, max).trimEnd()}…` : trimmed;
}

/** Liens d'une suite d'empans : empans consécutifs portant le même `href` = un seul lien (ex. une partie en gras). */
function textLinks(spans: readonly EmailSpan[]): { href: string; text: string }[] {
  const links: { href: string; text: string }[] = [];
  let previousHref: string | null = null;
  for (const span of spans) {
    const href = "variable" in span ? null : (span.href ?? null);
    const last = links[links.length - 1];
    if (href && !("variable" in span)) {
      if (last && previousHref === href) last.text += span.text;
      else links.push({ href, text: span.text });
    }
    previousHref = href;
  }
  return links;
}

/** Messages des liens à remplacer, dans l'ordre du document (boutons et liens du texte). */
function linkMessages(content: EmailContent): string[] {
  const messages: string[] = [];
  const pushTextLinks = (spans: readonly EmailSpan[]) => {
    for (const link of textLinks(spans)) {
      if (isPlaceholderUrl(link.href)) {
        messages.push(`Un lien du texte est à remplacer (« ${truncate(link.text, LINK_TEXT_MAX)} »).`);
      }
    }
  };

  for (const block of content.blocks) {
    if (block.type === "button") {
      if (isPlaceholderUrl(block.url)) {
        const label = block.label.trim();
        messages.push(
          label
            ? `Le bouton « ${label} » pointe vers un lien à remplacer.`
            : "Un bouton pointe vers un lien à remplacer.",
        );
      }
    } else if (block.type === "text") {
      for (const item of block.items) {
        if (item.kind === "paragraph") pushTextLinks(item.spans);
        else for (const bullet of item.items) pushTextLinks(bullet);
      }
    }
  }
  return messages;
}

/**
 * Problèmes « emplacement à remplacer » d'une Campagne : objet, texte d'aperçu, contenu, liens (dans cet ordre).
 * `content` nul (illisible) : seuls l'objet et l'aperçu sont analysés (le contenu est déjà signalé ailleurs).
 * Le nom de la Campagne n'est jamais analysé (interne, jamais envoyé).
 */
export function placeholderIssues(campaign: {
  subject: string;
  previewText: string | null;
  content: EmailContent | null;
}): PlaceholderIssue[] {
  const issues: PlaceholderIssue[] = [];

  const inSubject = findPlaceholders(campaign.subject);
  if (inSubject.length > 0) issues.push({ zone: "subject", message: placeholderMessage("L'objet", inSubject) });

  const inPreview = findPlaceholders(campaign.previewText ?? "");
  if (inPreview.length > 0) {
    issues.push({ zone: "previewText", message: placeholderMessage("Le texte d'aperçu", inPreview) });
  }

  if (campaign.content) {
    const inContent = uniqueInOrder(contentTexts(campaign.content).map(findPlaceholders));
    if (inContent.length > 0) issues.push({ zone: "content", message: placeholderMessage("Le contenu", inContent) });

    const links = linkMessages(campaign.content);
    for (const message of links.slice(0, MAX_LINK_MESSAGES)) issues.push({ zone: "links", message });
    const rest = links.length - MAX_LINK_MESSAGES;
    if (rest > 0) {
      issues.push({
        zone: "links",
        message: rest === 1 ? "Et 1 autre lien à remplacer." : `Et ${rest} autres liens à remplacer.`,
      });
    }
  }
  return issues;
}
