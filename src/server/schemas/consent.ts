import { z } from "zod";

import { bulkScopeSchema } from "@/server/schemas/contact-bulk";

/**
 * Texte d'attestation : constante SERVEUR, conservée telle quelle dans `consent_attestations.statement_text`.
 * Jamais lu du client (l'admin confirme ce texte, il ne le rédige pas). Changer le texte = incrémenter la version.
 */
export const CONSENT_ATTESTATION_TEXT =
  "J'atteste que ces personnes ont donné leur accord pour recevoir mes e-mails marketing, accord que je peux prouver.";
export const CONSENT_ATTESTATION_VERSION = 1;
/** Source écrite sur les contacts concernés. */
export const CONSENT_ATTESTATION_SOURCE = "Import attesté";
export const CONSENT_PROOF_MAX_LENGTH = 500;
export const CONSENT_SCOPE_LABEL_MAX_LENGTH = 150;
/** Source écrite quand le contact se réabonne lui-même. */
export const CONSENT_RESUBSCRIBE_SOURCE = "Réabonnement (lien de désinscription)";

/** Aperçu avant confirmation : portée = sélection (ids) ou tous les résultats d'un filtre. */
export const previewAttestationSchema = z.object({ scope: bulkScopeSchema });
export type PreviewAttestationData = z.output<typeof previewAttestationSchema>;

/**
 * Entrée de l'attestation en masse. `expectedCount` = nombre de contacts qui PASSERONT à « valide » affiché à l'admin
 * (hors Désinscrits et déjà valides) ; `acknowledged` = case « J'atteste » cochée ; la preuve est obligatoire.
 */
export const attestConsentSchema = z.object({
  scope: bulkScopeSchema,
  proofReference: z
    .string("La référence de la preuve est obligatoire")
    .trim()
    .min(1, "La référence de la preuve est obligatoire")
    .max(CONSENT_PROOF_MAX_LENGTH, "Référence de la preuve trop longue (500 caractères au maximum)")
    .refine((value) => !value.includes("\0"), "Caractère non autorisé"),
  scopeLabel: z.string().trim().min(1).max(CONSENT_SCOPE_LABEL_MAX_LENGTH).optional(),
  acknowledged: z.literal(true, "Vous devez confirmer l'attestation"),
  expectedCount: z.number().int().min(1),
});
export type AttestConsentData = z.output<typeof attestConsentSchema>;
export type AttestConsentInput = z.input<typeof attestConsentSchema>;
