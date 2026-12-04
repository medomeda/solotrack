/**
 * Aides pures de l'interface « Emails » (Phase 3) : statut affiché d'une Campagne, filtres de la liste, progression,
 * messages d'erreur français par raison, contrôles avant envoi. Aucune dépendance au navigateur : testé par Vitest.
 */
import type { EmailMessageStatus, EmailSkipReason } from "@/db/constants";
import { sanitizeEmailContent } from "@/lib/email-blocks";
import { type PlaceholderZone, placeholderIssues } from "@/lib/email-placeholders";
import type { Result } from "@/lib/result";
import { type EmailContent, emailContentSchema } from "@/server/schemas/email-content";
import type { CampaignProgress, CampaignSummary } from "@/server/services/email-campaigns";
import type { SenderField } from "@/server/services/email-settings";

/* -------------------------------------------------------------------------- */
/* Statut affiché                                                             */
/* -------------------------------------------------------------------------- */

export type CampaignDisplayStatus = "draft" | "sending" | "sent" | "sent_with_failures" | "cancelled";

export const DISPLAY_STATUS_LABELS: Record<CampaignDisplayStatus, string> = {
  draft: "Brouillon",
  sending: "En cours d'envoi",
  sent: "Envoyée",
  sent_with_failures: "Envoyée avec échecs",
  cancelled: "Annulée",
};

/** « Programmée » n'existe pas au lot 1 : traitée comme un brouillon si elle apparaissait. */
export function campaignDisplayStatus(
  campaign: Pick<CampaignSummary, "status" | "hasFailures">,
): CampaignDisplayStatus {
  switch (campaign.status) {
    case "sending":
      return "sending";
    case "sent":
      return campaign.hasFailures ? "sent_with_failures" : "sent";
    case "cancelled":
      return "cancelled";
    default:
      return "draft";
  }
}

export type CampaignFilter = "all" | CampaignDisplayStatus;

export const CAMPAIGN_FILTERS: ReadonlyArray<{ value: CampaignFilter; label: string }> = [
  { value: "all", label: "Toutes" },
  { value: "draft", label: DISPLAY_STATUS_LABELS.draft },
  { value: "sending", label: DISPLAY_STATUS_LABELS.sending },
  { value: "sent", label: DISPLAY_STATUS_LABELS.sent },
  { value: "sent_with_failures", label: DISPLAY_STATUS_LABELS.sent_with_failures },
  { value: "cancelled", label: DISPLAY_STATUS_LABELS.cancelled },
];

export function parseCampaignFilter(raw: string | string[] | undefined): CampaignFilter {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return CAMPAIGN_FILTERS.find((filter) => filter.value === value)?.value ?? "all";
}

export function campaignFilterHref(filter: CampaignFilter): string {
  return filter === "all" ? "/emails/campagnes" : `/emails/campagnes?statut=${filter}`;
}

export function filterCampaigns<T extends Pick<CampaignSummary, "status" | "hasFailures">>(
  campaigns: readonly T[],
  filter: CampaignFilter,
): T[] {
  if (filter === "all") return [...campaigns];
  return campaigns.filter((campaign) => campaignDisplayStatus(campaign) === filter);
}

/* -------------------------------------------------------------------------- */
/* Progression                                                                */
/* -------------------------------------------------------------------------- */

export type ProgressSummary = {
  /** Messages à envoyer au lancement (hors exclus). */
  total: number;
  /** Partis chez le fournisseur (envoyés, délivrés, rebonds, plaintes). */
  sent: number;
  failed: number;
  /** En attente ou en cours. */
  pending: number;
  /** Annulés ou retirés avant l'envoi. */
  cancelled: number;
  excluded: number;
  /** 0 à 100, jamais 100 tant qu'il reste des messages en attente. */
  percent: number;
};

export function summarizeProgress(progress: CampaignProgress): ProgressSummary {
  const sent = progress.sent + progress.delivered + progress.bounced + progress.complained;
  const pending = progress.queued + progress.sending;
  const cancelled = progress.cancelled + progress.skipped;
  const total = sent + progress.failed + pending + cancelled;
  const handled = total - pending;
  const raw = total === 0 ? 0 : Math.round((handled / total) * 100);
  return {
    total,
    sent,
    failed: progress.failed,
    pending,
    cancelled,
    excluded: progress.excluded,
    percent: pending > 0 ? Math.min(raw, 99) : raw,
  };
}

/* -------------------------------------------------------------------------- */
/* Formats                                                                    */
/* -------------------------------------------------------------------------- */

const numberFormat = new Intl.NumberFormat("fr-FR");
const dateTimeFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});
const dateFormat = new Intl.DateTimeFormat("fr-FR", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "Europe/Paris",
});

export function formatNumber(value: number): string {
  return numberFormat.format(value);
}

/** Taux (fraction) en pourcentage français ; « — » quand il n'est pas calculable (dénominateur nul). */
export function formatRate(rate: number | null): string {
  if (rate === null) return "—";
  return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(rate * 100)} %`;
}

export function plural(count: number, singular: string, pluralForm: string): string {
  return count > 1 ? pluralForm : singular;
}

export function formatDateTime(iso: string | null): string {
  return iso ? dateTimeFormat.format(new Date(iso)) : "—";
}

/** Instant ISO en jour de Paris : « 3 décembre 2026 ». */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso));
}

/** « AAAA-MM-JJ » (jour de Paris) en « 3 décembre 2026 ». */
export function formatDay(day: string): string {
  const [year, month, date] = day.split("-").map(Number);
  if (!year || !month || !date) return day;
  return dateFormat.format(new Date(Date.UTC(year, month - 1, date, 12)));
}

export function displayName(contact: { firstName: string | null; lastName: string | null; email: string }): string {
  return [contact.firstName, contact.lastName].filter(Boolean).join(" ") || contact.email;
}

/* -------------------------------------------------------------------------- */
/* Messages d'erreur                                                          */
/* -------------------------------------------------------------------------- */

export const SENDER_FIELD_LABELS: Record<SenderField, string> = {
  senderName: "le nom affiché",
  replyToEmail: "l'adresse de réponse",
  legalName: "la raison sociale",
  legalAddress: "l'adresse postale",
};

/** Message français précis pour l'échec d'une action d'envoi (`details.reason`), sinon le message du serveur. */
export function describeEmailError(result: Extract<Result<unknown>, { success: false }>): string {
  const details = result.details;
  switch (details?.reason) {
    case "not_draft":
      return "Cette Campagne n'est plus un brouillon : elle ne peut plus être modifiée. Dupliquez-la pour écrire une nouvelle édition.";
    case "no_target":
      return "Choisissez à qui envoyer cette Campagne.";
    case "segment_missing":
      return "Le Segment choisi a été supprimé : choisissez un autre ciblage.";
    case "launch_blocked":
      return details.issues?.length
        ? `La Campagne ne peut pas encore être envoyée : ${details.issues.join(" ")}`
        : "La Campagne ne peut pas encore être envoyée.";
    case "count_changed":
      return `Le nombre de destinataires a changé (${formatNumber(details.currentCount ?? 0)} maintenant) : relisez le récapitulatif avant d'envoyer.`;
    case "no_recipients":
      return "Aucun destinataire éligible : l'envoi est impossible.";
    case "already_launched":
      return "Cette Campagne a déjà été lancée.";
    case "sender_incomplete":
      return "L'Expéditeur est incomplet : renseignez-le dans Paramètres > Expéditeur.";
    case "rate_limited":
      return "Trop de tests envoyés : réessayez dans une heure.";
    case "limit_reached":
      return "Le plafond d'envoi est atteint : l'envoi reprendra automatiquement.";
    case "sending":
      return "Cette Campagne est en cours d'envoi : annulez-la d'abord.";
    case "not_cancellable":
      return "Plus aucun message n'est en attente : il n'y a rien à annuler.";
    case "not_retryable":
      return "Aucun échec à renvoyer.";
    case "content_invalid":
      return "Ajoutez du contenu valide avant d'envoyer un test.";
    case "target_not_selection":
      return "Cette Campagne cible déjà un Segment, des Étiquettes ou tous les contacts : choisissez un autre brouillon ou un nouveau.";
    default:
      return result.error;
  }
}

/* -------------------------------------------------------------------------- */
/* Séquences                                                                  */
/* -------------------------------------------------------------------------- */

/** Message français d'un échec d'action sur une Séquence (`details.reason`, sinon code), jamais le mot « étape ». */
export function describeSequenceError(
  result: Extract<Result<unknown>, { success: false }>,
  notFoundMessage = "Cette Séquence n'existe plus : rechargez la page.",
): string {
  const details = result.details;
  switch (details?.reason) {
    case "activation_blocked":
      return details.issues?.length
        ? `La Séquence ne peut pas encore être activée : ${details.issues.join(" ")}`
        : "La Séquence ne peut pas encore être activée.";
    case "sequence_active":
      return "Séquence active : mettez-la en pause pour la modifier.";
    case "reorder_locked":
      return "L'ordre des e-mails ne peut plus changer une fois la Séquence activée.";
    case "sequence_limit":
      return "Vous avez atteint la limite de 50 Séquences : supprimez-en une avant d'en créer une autre.";
    case "step_limit":
      return "Une Séquence contient au plus 20 e-mails.";
    case "already_active":
      return "Cette Séquence est déjà active.";
    case "already_paused":
      return "Cette Séquence est déjà en pause.";
    case "not_active":
      return "Seule une Séquence active peut être mise en pause.";
    case "content_invalid":
      return "Ajoutez du contenu valide avant d'envoyer un test.";
    case "sender_incomplete":
    case "rate_limited":
    case "limit_reached":
      return describeEmailError(result);
  }
  switch (result.code) {
    case "NOT_FOUND":
      return notFoundMessage;
    case "FORBIDDEN":
      return "Votre rôle ne permet pas cette action.";
    case "INTERNAL":
      return "Une erreur est survenue : réessayez dans un instant.";
    default:
      return result.error;
  }
}

/* -------------------------------------------------------------------------- */
/* Modèles                                                                    */
/* -------------------------------------------------------------------------- */

/** « Utilisé dans 3 campagnes » ; « Pas encore utilisé » à 0. */
export function templateUsageLabel(usageCount: number): string {
  if (usageCount === 0) return "Pas encore utilisé";
  return `Utilisé dans ${formatNumber(usageCount)} ${plural(usageCount, "campagne", "campagnes")}`;
}

/**
 * Message français d'un échec d'action sur un Modèle. Le serveur donne déjà un texte précis pour `content_empty`,
 * `content_invalid` et `template_limit` ; seuls les codes génériques sont reformulés.
 */
export function describeTemplateError(
  result: Extract<Result<unknown>, { success: false }>,
  notFoundMessage = "Ce Modèle n'existe plus : rechargez la page.",
): string {
  switch (result.code) {
    case "NAME_TAKEN":
      return "Un Modèle porte déjà ce nom : choisissez-en un autre.";
    case "NOT_FOUND":
      return notFoundMessage;
    case "FORBIDDEN":
      return "Votre rôle ne permet pas cette action.";
    case "INTERNAL":
      return "Une erreur est survenue : réessayez dans un instant.";
    default:
      return result.error;
  }
}

/* -------------------------------------------------------------------------- */
/* Contrôles avant envoi                                                      */
/* -------------------------------------------------------------------------- */

export type DraftIssue = { message: string; step: "contenu" | "destinataires" | "envoi"; fieldId: string | null };

/** Identifiants des champs de l'éditeur (cibles des liens « Corriger »). */
export const CAMPAIGN_FIELD_IDS = {
  name: "campaign-name",
  subject: "campaign-subject",
  previewText: "campaign-preview-text",
  blocks: "campaign-add-block",
  target: "campaign-target",
} as const;

export type DraftState = {
  name: string;
  subject: string;
  /** Texte d'aperçu tel que saisi (chaîne vide = aucun). */
  previewText: string;
  content: EmailContent;
  hasTarget: boolean;
  senderComplete: boolean;
};

/** Champ à corriger pour chaque zone du garde-fou « emplacement à remplacer ». */
const PLACEHOLDER_FIELD_IDS: Record<PlaceholderZone, string> = {
  subject: CAMPAIGN_FIELD_IDS.subject,
  previewText: CAMPAIGN_FIELD_IDS.previewText,
  content: CAMPAIGN_FIELD_IDS.blocks,
  links: CAMPAIGN_FIELD_IDS.blocks,
};

/** Même logique que `launchIssues` du serveur (qui reste l'arbitre) : la liste affichée avant l'envoi. */
export function draftIssues(draft: DraftState): DraftIssue[] {
  const issues: DraftIssue[] = [];
  if (!draft.name.trim()) {
    issues.push({ message: "Donnez un nom à la Campagne.", step: "contenu", fieldId: CAMPAIGN_FIELD_IDS.name });
  }
  if (!draft.subject.trim()) {
    issues.push({ message: "L'objet est vide.", step: "contenu", fieldId: CAMPAIGN_FIELD_IDS.subject });
  }
  if (draft.content.blocks.length === 0) {
    issues.push({
      message: "Ajoutez au moins un bloc de contenu.",
      step: "contenu",
      fieldId: CAMPAIGN_FIELD_IDS.blocks,
    });
  } else if (!emailContentSchema.safeParse(sanitizeEmailContent(draft.content)).success) {
    issues.push({
      message: "Un lien ou un bloc est invalide : vérifiez les liens (http ou https seulement).",
      step: "contenu",
      fieldId: CAMPAIGN_FIELD_IDS.blocks,
    });
  }
  // Garde-fou « emplacement à remplacer » (ADR 008 §19) : mêmes messages que `launchIssues`
  for (const issue of placeholderIssues({
    subject: draft.subject,
    previewText: draft.previewText,
    content: draft.content,
  })) {
    issues.push({ message: issue.message, step: "contenu", fieldId: PLACEHOLDER_FIELD_IDS[issue.zone] });
  }
  if (!draft.hasTarget) {
    issues.push({
      message: "Choisissez à qui envoyer la Campagne.",
      step: "destinataires",
      fieldId: CAMPAIGN_FIELD_IDS.target,
    });
  }
  if (!draft.senderComplete) {
    issues.push({
      message: "L'Expéditeur est incomplet : renseignez-le dans Paramètres > Expéditeur.",
      step: "envoi",
      fieldId: null,
    });
  }
  return issues;
}

/** Libellés français des motifs d'exclusion, dans l'ordre d'affichage du récapitulatif. */
export const EXCLUSION_ORDER: readonly EmailSkipReason[] = [
  "unknown_consent",
  "unsubscribed",
  "unreachable",
  "invalid_email",
];

export const MESSAGE_FILTERS: ReadonlyArray<{ value: "all" | EmailMessageStatus; label: string }> = [
  { value: "all", label: "Tous" },
  { value: "failed", label: "Échecs" },
  { value: "queued", label: "En attente" },
  { value: "sent", label: "Envoyés" },
  { value: "delivered", label: "Délivrés" },
  { value: "excluded", label: "Exclus" },
  { value: "cancelled", label: "Annulés" },
];

export function parseMessageFilter(raw: string | string[] | undefined): "all" | EmailMessageStatus {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return MESSAGE_FILTERS.find((filter) => filter.value === value)?.value ?? "all";
}

export function parsePage(raw: string | string[] | undefined): number {
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  return Number.isInteger(value) && value >= 1 && value <= 100_000 ? value : 1;
}

export type EditorStep = "contenu" | "destinataires" | "envoi";

export const EDITOR_STEPS: ReadonlyArray<{ key: EditorStep; label: string }> = [
  { key: "contenu", label: "Contenu" },
  { key: "destinataires", label: "Destinataires" },
  { key: "envoi", label: "Envoi" },
];

export function parseEditorStep(raw: string | string[] | undefined): EditorStep {
  const value = Array.isArray(raw) ? raw[0] : raw;
  return EDITOR_STEPS.find((step) => step.key === value)?.key ?? "contenu";
}
