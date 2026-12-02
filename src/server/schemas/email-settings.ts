import { z } from "zod";

import { EMAIL_SENDER_NAME_MAX_LENGTH } from "@/db/constants";
import { hasControlChars } from "@/lib/control-chars";

const noControl = (value: string) => !hasControlChars(value);

/** Texte optionnel rogné ; vide = `null`. */
const optionalText = (max: number, label: string) =>
  z
    .string()
    .trim()
    .max(max, `${label} trop long (${max} caractères au maximum)`)
    .nullish()
    .transform((value) => (value ? value : null));

/**
 * Paramètres > Expéditeur (ADR 008 §1). Nom affiché : ni retour à la ligne, ni chevron, ni guillemet (injection
 * d'en-tête). Adresse de réponse : normalisée (minuscules, rognée), forme `a@b`. Adresse légale : multiligne permise.
 * Les plafonds sont bornés par la plateforme dans le service (variables d'environnement).
 */
export const updateEmailSettingsSchema = z.object({
  senderName: optionalText(EMAIL_SENDER_NAME_MAX_LENGTH, "Nom affiché").refine(
    (value) => value === null || /^[^\r\n<>"]+$/.test(value),
    "Le nom affiché ne peut contenir ni retour à la ligne, ni chevron, ni guillemet",
  ),
  replyToEmail: z
    .string()
    .trim()
    .toLowerCase()
    .max(254)
    .nullish()
    .transform((value) => (value ? value : null))
    .refine((value) => value === null || /^[^@\s<>,;]+@[^@\s<>,;]+$/.test(value), "Adresse de réponse invalide"),
  legalName: optionalText(200, "Raison sociale").refine((v) => v === null || noControl(v), "Caractère non autorisé"),
  legalAddress: optionalText(400, "Adresse").refine(
    (value) => value === null || !hasControlChars(value, true),
    "Caractère non autorisé",
  ),
  dailyLimit: z.number().int().min(1).max(100_000),
  monthlyLimit: z.number().int().min(1).max(10_000_000),
  trackOpens: z.boolean(),
});
export type UpdateEmailSettingsData = z.output<typeof updateEmailSettingsSchema>;
export type UpdateEmailSettingsInput = z.input<typeof updateEmailSettingsSchema>;
