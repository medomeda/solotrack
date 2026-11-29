import { eq } from "drizzle-orm";

import { BRAND_COLORS, BRAND_DISPLAY_NAME_MAX_LENGTH, type BrandColor, type BrandLogoMimeType } from "@/db/constants";
import { brandProfiles, organization } from "@/db/schema";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import type { UpdateBrandProfileData } from "@/server/schemas/brand-profile";
import type { WorkspaceContext } from "@/server/services/workspace-context";

/** Teinte par défaut d'un workspace sans profil de marque. */
export const DEFAULT_BRAND_COLOR: BrandColor = "bleu";

/** Profil de marque tel qu'exposé à l'interface (jamais les octets du logo). */
export type BrandProfileView = {
  displayName: string;
  color: BrandColor;
  /** URL du logo (suffixée par `?v=` pour l'invalidation du cache), `null` sans logo. */
  logoUrl: string | null;
  /** Faux tant que l'admin n'a jamais enregistré de profil (valeurs par défaut affichées). */
  isConfigured: boolean;
};

function toBrandColor(value: string): BrandColor {
  return BRAND_COLORS.find((color) => color === value) ?? DEFAULT_BRAND_COLOR;
}

function logFailure(event: string, ctx: WorkspaceContext, error: unknown): void {
  log("error", event, {
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    errorName: error instanceof Error ? error.name : "unknown",
  });
}

/**
 * Lecture du profil de marque d'un workspace (select explicite : le logo n'est jamais chargé ici).
 * Ligne absente : nom du workspace (tronqué à 80) et teinte par défaut.
 * `logoPath` : chemin de la route qui sert le logo dans ce contexte (dashboard ou page publique).
 */
export async function loadBrandProfile(workspaceId: string, logoPath: string): Promise<BrandProfileView> {
  const [row] = await db
    .select({
      displayName: brandProfiles.displayName,
      color: brandProfiles.color,
      logoUpdatedAt: brandProfiles.logoUpdatedAt,
    })
    .from(brandProfiles)
    .where(eq(brandProfiles.workspaceId, workspaceId))
    .limit(1);
  if (row) {
    return {
      displayName: row.displayName,
      color: toBrandColor(row.color),
      logoUrl: row.logoUpdatedAt ? `${logoPath}?v=${row.logoUpdatedAt.getTime()}` : null,
      isConfigured: true,
    };
  }
  const [workspace] = await db
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, workspaceId))
    .limit(1);
  const fallback = (workspace?.name ?? "").trim().slice(0, BRAND_DISPLAY_NAME_MAX_LENGTH) || "Mon espace";
  return { displayName: fallback, color: DEFAULT_BRAND_COLOR, logoUrl: null, isConfigured: false };
}

/** Route du logo pour l'aperçu du dashboard (session obligatoire). */
export const DASHBOARD_LOGO_PATH = "/api/brand/logo";

export async function getBrandProfile(ctx: WorkspaceContext): Promise<BrandProfileView> {
  return loadBrandProfile(ctx.workspaceId, DASHBOARD_LOGO_PATH);
}

/** Octets du logo d'un workspace, lus UNIQUEMENT par les routes du logo. */
export async function readBrandLogo(
  workspaceId: string,
): Promise<{ bytes: Buffer; mimeType: string; updatedAt: Date } | null> {
  const [row] = await db
    .select({ logo: brandProfiles.logo, mimeType: brandProfiles.logoMimeType, updatedAt: brandProfiles.logoUpdatedAt })
    .from(brandProfiles)
    .where(eq(brandProfiles.workspaceId, workspaceId))
    .limit(1);
  if (!row?.logo || !row.mimeType || !row.updatedAt) return null;
  return { bytes: row.logo, mimeType: row.mimeType, updatedAt: row.updatedAt };
}

/**
 * Type réel d'une image d'après ses octets d'en-tête (le type déclaré par le navigateur est ignoré).
 * PNG, JPEG et WebP seulement : tout le reste (SVG compris, qui peut porter du script) renvoie `null`.
 */
export function detectLogoMimeType(bytes: Uint8Array): BrandLogoMimeType | null {
  const starts = (signature: number[], offset = 0) =>
    bytes.length >= offset + signature.length && signature.every((byte, i) => bytes[offset + i] === byte);
  if (starts([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (starts([0xff, 0xd8, 0xff])) return "image/jpeg";
  // "RIFF" .... "WEBP"
  if (starts([0x52, 0x49, 0x46, 0x46]) && starts([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

/** Ligne à créer si le profil n'existe pas encore (nom par défaut = vue actuelle). */
async function defaultsFor(ctx: WorkspaceContext): Promise<{ displayName: string; color: BrandColor }> {
  const current = await getBrandProfile(ctx);
  return { displayName: current.displayName, color: current.color };
}

export async function updateBrandProfile(
  ctx: WorkspaceContext,
  data: UpdateBrandProfileData,
): Promise<Result<BrandProfileView>> {
  try {
    await db
      .insert(brandProfiles)
      .values({ workspaceId: ctx.workspaceId, displayName: data.displayName, color: data.color })
      .onConflictDoUpdate({
        target: brandProfiles.workspaceId,
        set: { displayName: data.displayName, color: data.color, updatedAt: new Date() },
      });
    log("info", "brand_profile.updated", { workspaceId: ctx.workspaceId, userId: ctx.userId });
    return ok(await getBrandProfile(ctx));
  } catch (e) {
    logFailure("brand_profile.update_failed", ctx, e);
    return fail("INTERNAL");
  }
}

export async function uploadBrandLogo(ctx: WorkspaceContext, file: File): Promise<Result<BrandProfileView>> {
  try {
    const bytes = Buffer.from(await file.arrayBuffer());
    const mimeType = detectLogoMimeType(bytes);
    if (!mimeType) return fail("VALIDATION", undefined, "Format non pris en charge (PNG, JPEG ou WebP)");

    const now = new Date();
    const defaults = await defaultsFor(ctx);
    await db
      .insert(brandProfiles)
      .values({ workspaceId: ctx.workspaceId, ...defaults, logo: bytes, logoMimeType: mimeType, logoUpdatedAt: now })
      .onConflictDoUpdate({
        target: brandProfiles.workspaceId,
        set: { logo: bytes, logoMimeType: mimeType, logoUpdatedAt: now, updatedAt: now },
      });
    log("info", "brand_profile.logo_updated", { workspaceId: ctx.workspaceId, userId: ctx.userId });
    return ok(await getBrandProfile(ctx));
  } catch (e) {
    logFailure("brand_profile.logo_failed", ctx, e);
    return fail("INTERNAL");
  }
}

export async function removeBrandLogo(ctx: WorkspaceContext): Promise<Result<BrandProfileView>> {
  try {
    await db
      .update(brandProfiles)
      .set({ logo: null, logoMimeType: null, logoUpdatedAt: null })
      .where(eq(brandProfiles.workspaceId, ctx.workspaceId));
    log("info", "brand_profile.logo_removed", { workspaceId: ctx.workspaceId, userId: ctx.userId });
    return ok(await getBrandProfile(ctx));
  } catch (e) {
    logFailure("brand_profile.logo_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/**
 * Réponse HTTP d'un logo : type relu en base, `nosniff`, cache d'un jour (l'URL change avec `?v=`),
 * CSP interdisant tout script si l'image était ouverte directement. 404 sans logo.
 */
export function brandLogoResponse(logo: Awaited<ReturnType<typeof readBrandLogo>>): Response {
  if (!logo) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(logo.bytes), {
    status: 200,
    headers: {
      "Content-Type": logo.mimeType,
      "Content-Length": String(logo.bytes.length),
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "public, max-age=86400",
      "Content-Security-Policy": "default-src 'none'; sandbox",
      "Last-Modified": logo.updatedAt.toUTCString(),
    },
  });
}
