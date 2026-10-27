import { z } from "zod";

import { CONTACT_TYPES } from "@/db/constants";

/** Taille de page de la Liste (pagination côté serveur). */
export const CONTACTS_PAGE_SIZE = 50;

const MAX_NAME_LENGTH = 100;
const MAX_PHONE_LENGTH = 40;
const MAX_EMAIL_LENGTH = 254;
const MAX_NOTES_LENGTH = 10_000;
const MAX_LEAD_SCORE = 1_000_000;

/** E-mail normalisé avant toute écriture : rogné, en minuscules, au format valide (la base refuse le reste). */
export const emailSchema = z
  .string("Adresse e-mail obligatoire")
  .trim()
  .toLowerCase()
  .min(1, "Adresse e-mail obligatoire")
  .max(MAX_EMAIL_LENGTH, "Adresse e-mail trop longue")
  .pipe(z.email("Adresse e-mail invalide"));

/** Texte libre rogné ; une chaîne vide devient `null` (champ effacé). */
const clearableText = (max: number, tooLongMessage: string) =>
  z
    .string()
    .trim()
    .max(max, tooLongMessage)
    // PostgreSQL refuse le caractère NUL : sans ce garde-fou, une seule ligne ferait échouer tout un lot d'import.
    .refine((value) => !value.includes("\0"), "Caractère non autorisé")
    .transform((value) => (value === "" ? null : value));

export const firstNameSchema = clearableText(MAX_NAME_LENGTH, "Prénom trop long");
export const lastNameSchema = clearableText(MAX_NAME_LENGTH, "Nom trop long");
export const phoneSchema = clearableText(MAX_PHONE_LENGTH, "Numéro de téléphone trop long");

export const contactTypeSchema = z.enum(CONTACT_TYPES, "Type de contact invalide");

export const leadScoreSchema = z
  .number("Le score doit être un nombre")
  .int("Le score doit être un nombre entier")
  .min(0, "Le score ne peut pas être négatif")
  .max(MAX_LEAD_SCORE, "Score trop élevé");

const uuidSchema = z.uuid("Identifiant invalide");

/** Création manuelle : seul l'e-mail est obligatoire ; type « prospect » par défaut ; étape choisie dans le formulaire. */
export const createContactSchema = z.object({
  email: emailSchema,
  firstName: firstNameSchema.optional().transform((value) => value ?? null),
  lastName: lastNameSchema.optional().transform((value) => value ?? null),
  phone: phoneSchema.optional().transform((value) => value ?? null),
  type: contactTypeSchema.default("prospect"),
  pipelineStageId: uuidSchema,
});
export type CreateContactInput = z.input<typeof createContactSchema>;
export type CreateContactData = z.output<typeof createContactSchema>;

/**
 * Modification partielle : un champ absent reste inchangé, une chaîne vide efface le champ.
 * Objet strict : l'origine (`sourceId`), le workspace et tout autre champ sont refusés (VALIDATION).
 */
export const contactPatchSchema = z.strictObject({
  email: emailSchema.optional(),
  firstName: firstNameSchema.optional(),
  lastName: lastNameSchema.optional(),
  phone: phoneSchema.optional(),
  type: contactTypeSchema.optional(),
  leadScore: leadScoreSchema.optional(),
});
export type ContactPatchInput = z.input<typeof contactPatchSchema>;
export type ContactPatchData = z.output<typeof contactPatchSchema>;

export const updateContactSchema = z.object({
  id: uuidSchema,
  patch: contactPatchSchema.refine((patch) => Object.keys(patch).length > 0, "Aucune modification"),
});
export type UpdateContactInput = z.input<typeof updateContactSchema>;

export const updateContactNotesSchema = z.object({
  id: uuidSchema,
  notes: z
    .string()
    .max(MAX_NOTES_LENGTH, "Notes trop longues")
    .transform((value) => (value.trim() === "" ? null : value)),
});
export type UpdateContactNotesInput = z.input<typeof updateContactNotesSchema>;

export const changeContactStageSchema = z.object({ id: uuidSchema, pipelineStageId: uuidSchema });
export type ChangeContactStageInput = z.input<typeof changeContactStageSchema>;

export const contactTagLinkSchema = z.object({ contactId: uuidSchema, tagId: uuidSchema });
export type ContactTagLinkInput = z.input<typeof contactTagLinkSchema>;

export const contactIdSchema = z.object({ id: uuidSchema });
export type ContactIdInput = z.input<typeof contactIdSchema>;

/** Paramètre de page de la Liste : toute valeur invalide retombe sur la page 1. */
export function parsePageParam(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const page = Number(raw);
  return Number.isInteger(page) && page >= 1 && page <= 100_000 ? page : 1;
}
