import { z } from "zod";

import { contactTypeSchema, emailSchema } from "@/server/schemas/contacts";

const MAX_NAME_LENGTH = 100;
const MAX_PHONE_LENGTH = 40;
const MAX_CONSENT_SOURCE_LENGTH = 100;

/** Texte optionnel rogné ; absent ou vide = `null` (rien à compléter). */
const optionalText = (max: number, tooLongMessage: string) =>
  z
    .string()
    .trim()
    .max(max, tooLongMessage)
    .optional()
    .transform((value) => (value === undefined || value === "" ? null : value));

/**
 * Corps de `POST /api/contacts`. Objet STRICT : toute clé inconnue, notamment `workspaceId`,
 * est refusée (le workspace vient uniquement de la session).
 */
export const contactApiSchema = z.strictObject({
  email: emailSchema,
  firstName: optionalText(MAX_NAME_LENGTH, "Prénom trop long"),
  lastName: optionalText(MAX_NAME_LENGTH, "Nom trop long"),
  phone: optionalText(MAX_PHONE_LENGTH, "Numéro de téléphone trop long"),
  type: contactTypeSchema.optional(),
  sourceId: z.uuid("Identifiant invalide").optional(),
  pipelineStageId: z.uuid("Identifiant invalide").optional(),
  consentAt: z.iso
    .datetime({ offset: true, message: "Date de consentement invalide" })
    .transform((value) => new Date(value))
    .optional(),
  consentSource: optionalText(MAX_CONSENT_SOURCE_LENGTH, "Source du consentement trop longue"),
});
export type ContactApiInput = z.input<typeof contactApiSchema>;
export type ContactApiData = z.output<typeof contactApiSchema>;
