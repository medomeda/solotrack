import { z } from "zod";

import { HEX_COLOR_REGEX } from "@/db/constants";

export const MAX_TAG_NAME_LENGTH = 50;

const uuidSchema = z.uuid("Identifiant invalide");

/** Nom d'étiquette rogné, de 1 à 50 caractères (unicité insensible à la casse contrôlée par le service). */
export const tagNameSchema = z
  .string("Le nom de l'étiquette est obligatoire")
  .trim()
  .min(1, "Le nom de l'étiquette est obligatoire")
  .max(MAX_TAG_NAME_LENGTH, "Nom d'étiquette trop long")
  .refine((value) => !value.includes("\0"), "Caractère non autorisé");

/** Couleur #RRGGBB normalisée en minuscules (même format que le CHECK de la base). */
export const tagColorSchema = z
  .string("Couleur invalide")
  .trim()
  .regex(new RegExp(HEX_COLOR_REGEX), "Couleur invalide")
  .transform((value) => value.toLowerCase());

/** Couleur absente : le service choisit une teinte de la palette. */
export const createTagSchema = z.strictObject({
  name: tagNameSchema,
  color: tagColorSchema.optional(),
});
export type CreateTagInput = z.input<typeof createTagSchema>;
export type CreateTagData = z.output<typeof createTagSchema>;

export const updateTagSchema = z
  .strictObject({
    id: uuidSchema,
    name: tagNameSchema.optional(),
    color: tagColorSchema.optional(),
  })
  .refine((data) => data.name !== undefined || data.color !== undefined, "Aucune modification");
export type UpdateTagInput = z.input<typeof updateTagSchema>;
export type UpdateTagData = z.output<typeof updateTagSchema>;

export const tagIdSchema = z.object({ id: uuidSchema });
export type TagIdInput = z.input<typeof tagIdSchema>;
