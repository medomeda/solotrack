"use server";

import { z } from "zod";

import { ok, type Result } from "@/lib/result";
import { runAction } from "@/server/actions/run-action";
import { updateBrandProfileSchema, uploadBrandLogoSchema } from "@/server/schemas/brand-profile";
import {
  type BrandProfileView,
  getBrandProfile,
  removeBrandLogo,
  updateBrandProfile,
  uploadBrandLogo,
} from "@/server/services/brand-profile";

const REVALIDATED_PATHS = ["/parametres/profil-de-marque", "/lead-magnets"] as const;

/** Entrée : aucune. Tous les rôles. Sortie : nom affiché, couleur (clé de palette), URL du logo, `isConfigured`. */
export async function getBrandProfileAction(input?: unknown): Promise<Result<BrandProfileView>> {
  return runAction(input ?? {}, z.object({}), "read", async (ctx) => ok(await getBrandProfile(ctx)));
}

/** Entrée : `{ displayName: string (1-80), color: BrandColor }`. Rôle : admin. */
export async function updateBrandProfileAction(input: unknown): Promise<Result<BrandProfileView>> {
  return runAction(
    input,
    updateBrandProfileSchema,
    "configure",
    (ctx, data) => updateBrandProfile(ctx, data),
    REVALIDATED_PATHS,
  );
}

/**
 * Entrée : `FormData` avec un champ `logo` (PNG, JPEG ou WebP, ≤ 256 Kio ; SVG refusé). Rôle : admin.
 * Le type est vérifié sur les octets ; erreur `VALIDATION` avec un message explicite sinon.
 */
export async function uploadBrandLogoAction(input: unknown): Promise<Result<BrandProfileView>> {
  return runAction(
    input,
    uploadBrandLogoSchema,
    "configure",
    (ctx, file) => uploadBrandLogo(ctx, file),
    REVALIDATED_PATHS,
  );
}

/** Entrée : aucune. Retire le logo. Rôle : admin. */
export async function removeBrandLogoAction(input?: unknown): Promise<Result<BrandProfileView>> {
  return runAction(input ?? {}, z.object({}), "configure", (ctx) => removeBrandLogo(ctx), REVALIDATED_PATHS);
}
