import { z } from "zod";

import { BRAND_COLORS, BRAND_DISPLAY_NAME_MAX_LENGTH, BRAND_LOGO_MAX_BYTES } from "@/db/constants";

/** Nom affiché sur les pages publiques : rogné, 1 à 80 caractères. */
export const brandDisplayNameSchema = z
  .string("Le nom affiché est obligatoire")
  .trim()
  .min(1, "Le nom affiché est obligatoire")
  .max(BRAND_DISPLAY_NAME_MAX_LENGTH, "Nom affiché trop long (80 caractères au maximum)")
  .refine((value) => !value.includes("\0"), "Caractère non autorisé");

/** Couleur principale : clé d'une des 8 teintes de la palette (jeton `--tag-<clé>-dot`), jamais un hexadécimal. */
export const brandColorSchema = z.enum(BRAND_COLORS, "Couleur invalide");

export const updateBrandProfileSchema = z.strictObject({
  displayName: brandDisplayNameSchema,
  color: brandColorSchema,
});
export type UpdateBrandProfileInput = z.input<typeof updateBrandProfileSchema>;
export type UpdateBrandProfileData = z.output<typeof updateBrandProfileSchema>;

/**
 * Téléversement du logo : `FormData` avec un champ `logo` (fichier non vide, ≤ 256 Kio).
 * Le type réel est vérifié par le service sur les octets d'en-tête (le type déclaré par le navigateur est ignoré).
 */
export const uploadBrandLogoSchema = z
  .instanceof(FormData, { message: "Fichier manquant" })
  .transform((form) => form.get("logo"))
  .pipe(
    z
      .instanceof(File, { message: "Fichier manquant" })
      .refine((file) => file.size > 0, "Fichier vide")
      .refine((file) => file.size <= BRAND_LOGO_MAX_BYTES, "Logo trop lourd (256 Kio au maximum)"),
  );
