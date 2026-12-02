/**
 * Édition des blocs d'une Campagne (Phase 3) : création, déplacement, retrait, nettoyage avant enregistrement.
 * Fonctions pures et immuables ; les identifiants sont fournis par l'appelant (testable sans navigateur).
 */
import type { EmailBlock, EmailContent, EmailSpan } from "@/server/schemas/email-content";

export type EmailBlockType = EmailBlock["type"];

export const BLOCK_TYPE_LABELS: Record<EmailBlockType, string> = {
  heading: "Titre",
  text: "Texte",
  button: "Bouton",
  divider: "Séparateur",
  logo: "Logo",
};

export const BLOCK_TYPES: readonly EmailBlockType[] = ["heading", "text", "button", "divider", "logo"];

export type TextBlock = Extract<EmailBlock, { type: "text" }>;
export type TextItem = TextBlock["items"][number];

export function createBlock(type: EmailBlockType, id: string): EmailBlock {
  switch (type) {
    case "heading":
      return { id, type, text: "" };
    case "text":
      return { id, type, items: [{ kind: "paragraph", spans: [{ text: "" }] }] };
    case "button":
      return { id, type, label: "", url: "" };
    case "divider":
      return { id, type };
    case "logo":
      return { id, type };
  }
}

/** Déplace l'élément de `from` vers `to` (bornes respectées) ; renvoie la même liste si rien ne change. */
export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  if (from < 0 || from >= items.length || to < 0 || to >= items.length || from === to) return [...items];
  const next = [...items];
  const [moved] = next.splice(from, 1);
  if (moved !== undefined) next.splice(to, 0, moved);
  return next;
}

export function removeAt<T>(items: readonly T[], index: number): T[] {
  return items.filter((_, i) => i !== index);
}

export function replaceAt<T>(items: readonly T[], index: number, value: T): T[] {
  return items.map((item, i) => (i === index ? value : item));
}

/** Le texte brut d'une suite de fragments (la variable prénom s'écrit « [Prénom] »), pour les résumés. */
export function spansToPlain(spans: readonly EmailSpan[]): string {
  return spans.map((span) => ("variable" in span ? "[Prénom]" : span.text)).join("");
}

/** Résumé d'un bloc pour les listes et les annonces d'accessibilité. */
export function blockSummary(block: EmailBlock): string {
  switch (block.type) {
    case "heading":
      return block.text.trim() || "Titre vide";
    case "text": {
      const first = block.items[0];
      const plain = first
        ? first.kind === "paragraph"
          ? spansToPlain(first.spans)
          : spansToPlain(first.items[0] ?? [])
        : "";
      return plain.trim().slice(0, 60) || "Texte vide";
    }
    case "button":
      return block.label.trim() || "Bouton sans libellé";
    case "divider":
      return "Séparateur";
    case "logo":
      return "Logo de la marque";
  }
}

function keepSpan(span: EmailSpan): boolean {
  return "variable" in span || span.text.length > 0;
}

function cleanSpan(span: EmailSpan): EmailSpan {
  if ("variable" in span) return span;
  const { href, ...rest } = span;
  const link = href?.trim();
  return link ? { ...rest, href: link } : rest;
}

function cleanSpans(spans: readonly EmailSpan[]): EmailSpan[] {
  return spans.filter(keepSpan).map(cleanSpan);
}

/**
 * Forme enregistrée : fragments, paragraphes et puces vides retirés, lien vide retiré, et blocs entièrement vides
 * (titre sans texte, texte sans contenu, bouton sans libellé ni lien) abandonnés. Un bloc à moitié rempli (bouton
 * sans lien, lien invalide) est conservé : le serveur le refuse et l'éditeur le signale. C'est sur cette forme que le
 * serveur valide, donc aussi sur elle que le client contrôle.
 */
export function sanitizeEmailContent(content: EmailContent): EmailContent {
  const blocks: EmailBlock[] = [];
  for (const block of content.blocks) {
    if (block.type === "heading") {
      if (block.text.trim() !== "") blocks.push(block);
    } else if (block.type === "button") {
      if (block.label.trim() !== "" || block.url.trim() !== "") blocks.push(block);
    } else if (block.type === "text") {
      const items: TextItem[] = [];
      for (const item of block.items) {
        if (item.kind === "paragraph") {
          const spans = cleanSpans(item.spans);
          if (spans.length > 0) items.push({ kind: "paragraph", spans });
        } else {
          const bullets = item.items.map(cleanSpans).filter((spans) => spans.length > 0);
          if (bullets.length > 0) items.push({ kind: "bullets", items: bullets });
        }
      }
      if (items.length > 0) blocks.push({ ...block, items });
    } else {
      blocks.push(block);
    }
  }
  return { ...content, blocks };
}

/** Nombre de blocs d'un type (pour limiter les logos, par exemple). */
export function countBlocks(content: EmailContent, type: EmailBlockType): number {
  return content.blocks.filter((block) => block.type === type).length;
}
