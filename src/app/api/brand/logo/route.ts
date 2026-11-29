/**
 * GET /api/brand/logo : logo du profil de marque du workspace de la session (aperçu du dashboard).
 * Tous les rôles. 401 sans session, 404 sans logo ; autres méthodes : 405.
 */
import { NextResponse } from "next/server";

import { fail } from "@/lib/result";
import { brandLogoResponse, readBrandLogo } from "@/server/services/brand-profile";
import { getWorkspaceContext } from "@/server/services/workspace-context";

export async function GET() {
  const ctx = await getWorkspaceContext();
  if (!ctx) return NextResponse.json(fail("UNAUTHORIZED"), { status: 401 });
  try {
    const response = brandLogoResponse(await readBrandLogo(ctx.workspaceId));
    // Image privée au workspace : pas de cache partagé
    response.headers.set("Cache-Control", "private, max-age=86400");
    return response;
  } catch {
    return NextResponse.json(fail("INTERNAL"), { status: 500 });
  }
}

function methodNotAllowed() {
  return NextResponse.json(
    { success: false, error: "Méthode non autorisée", code: "VALIDATION" },
    { status: 405, headers: { Allow: "GET" } },
  );
}

export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
