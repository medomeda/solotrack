/** Libellés français des valeurs de l'envoi d'e-mails (Phase 3) : états, statuts, motifs. Vocabulaire de `docs/PRD.md` §7 et du PRD de phase. */
import type {
  EmailCampaignStatus,
  EmailMessageStatus,
  EmailSkipReason,
  EmailTargetMode,
  MarketingState,
} from "@/db/constants";

export const MARKETING_STATE_LABELS: Record<MarketingState, string> = {
  valid: "Consentement valide",
  unknown: "Consentement inconnu",
  unsubscribed: "Désinscrit",
  unreachable: "Injoignable",
};

export const CAMPAIGN_STATUS_LABELS: Record<EmailCampaignStatus, string> = {
  draft: "Brouillon",
  scheduled: "Programmée",
  sending: "En cours d'envoi",
  sent: "Envoyée",
  cancelled: "Annulée",
};

export const TARGET_MODE_LABELS: Record<EmailTargetMode, string> = {
  segment: "Un Segment",
  tags: "Des Étiquettes",
  selection: "Une sélection de contacts",
  all: "Tous les contacts éligibles",
};

export const MESSAGE_STATUS_LABELS: Record<EmailMessageStatus, string> = {
  queued: "En attente",
  sending: "En cours",
  sent: "Envoyé",
  delivered: "Délivré",
  bounced: "Rebond",
  complained: "Plainte",
  failed: "Échec",
  excluded: "Exclu",
  skipped: "Retiré avant l'envoi",
  cancelled: "Annulé",
};

export const SKIP_REASON_LABELS: Record<EmailSkipReason, string> = {
  unknown_consent: "Consentement inconnu",
  unsubscribed: "Désinscrit",
  unreachable: "Adresse injoignable",
  invalid_email: "Adresse invalide",
  campaign_cancelled: "Campagne annulée",
  too_late: "Envoi trop tardif",
  step_removed: "E-mail retiré de la Séquence",
};

/** Codes d'erreur d'envoi (`email_messages.last_error_code`) en français. */
export const SEND_ERROR_LABELS: Record<string, string> = {
  rate_limited: "Limite de débit du fournisseur",
  provider_unavailable: "Service d'envoi indisponible",
  concurrent_request: "Requête simultanée",
  validation: "Adresse ou contenu refusé par le fournisseur",
  provider_auth: "Accès au fournisseur refusé",
  idempotency_conflict: "Conflit d'envoi : vérifier avant de renvoyer",
  bad_response: "Réponse incomplète du fournisseur",
  render_error: "Erreur de préparation du message",
  provider_failed: "Échec signalé par le fournisseur",
  interrupted: "Envoi interrompu",
};

export function sendErrorLabel(code: string | null): string {
  return code ? (SEND_ERROR_LABELS[code] ?? "Erreur d'envoi") : "";
}

/** Types d'Activité de la Phase 3 (fiche contact). */
export const EMAIL_ACTIVITY_LABELS: Record<string, string> = {
  email_sent: "E-mail envoyé",
  email_clicked: "Lien cliqué",
  email_bounced: "Adresse injoignable",
  email_unsubscribed: "Désinscription",
  email_resubscribed: "Réabonnement",
  consent_recorded: "Consentement enregistré",
};
