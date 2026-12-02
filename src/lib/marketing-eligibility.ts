/**
 * Règle d'éligibilité marketing (ADR 008 §3), version PURE : source de vérité lisible, dont `marketingStateSql`
 * (`server/services/marketing-eligibility.ts`) est l'équivalent SQL. Un test de parité les confronte sur toutes les
 * combinaisons. Aucune dépendance serveur : utilisable côté interface pour afficher l'état d'un contact.
 */
import type { EmailSkipReason, MarketingState } from "@/db/constants";

/** Forme minimale d'une adresse envoyable : `x@y.z`, sans espace, 254 caractères au plus. */
export const SENDABLE_EMAIL_PATTERN = "^[^@\\s]+@[^@\\s]+\\.[^@\\s]+$";
export const SENDABLE_EMAIL_MAX_LENGTH = 254;
const SENDABLE_EMAIL_REGEX = new RegExp(SENDABLE_EMAIL_PATTERN);

export function isSendableEmail(email: string): boolean {
  return email.length <= SENDABLE_EMAIL_MAX_LENGTH && SENDABLE_EMAIL_REGEX.test(email);
}

export type MarketingInput = {
  /** `contacts.consent_status` : `unknown`, `granted` ou `withdrawn` (toute autre valeur vaut `unknown`, fail secure). */
  consentStatus: string;
  /** `contacts.unreachable_at` : non nul = rebond définitif. */
  unreachableAt: Date | null;
};

/**
 * État calculé, jamais stocké. Priorité : désinscrit (refus exprès) > injoignable > inconnu > valide.
 * Seul `consent_status = 'granted'` donne `valid` : toute valeur inattendue est `unknown`.
 */
export function resolveMarketingState(input: MarketingInput): MarketingState {
  if (input.consentStatus === "withdrawn") return "unsubscribed";
  if (input.unreachableAt !== null) return "unreachable";
  if (input.consentStatus === "granted") return "valid";
  return "unknown";
}

/** Motif d'exclusion (`null` = destinataire) : l'état d'abord, puis l'adresse invalide. */
export function exclusionReason(input: MarketingInput & { email: string }): EmailSkipReason | null {
  const state = resolveMarketingState(input);
  if (state === "unsubscribed") return "unsubscribed";
  if (state === "unreachable") return "unreachable";
  if (state === "unknown") return "unknown_consent";
  return isSendableEmail(input.email) ? null : "invalid_email";
}

/** Règle d'éligibilité unique : consentement valide, non injoignable, adresse valide. */
export function isEligible(input: MarketingInput & { email: string }): boolean {
  return exclusionReason(input) === null;
}
