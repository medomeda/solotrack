/**
 * GET /api/public/brand/[workspaceId]/logo?v=<logoUpdatedAt> : logo du Profil de marque pour les e-mails (ADR 008 §13).
 * Public par nature (le logo d'un expéditeur) ; 404 sans logo ou identifiant invalide ; aucune autre donnée du Profil exposée.
 */
import { NextResponse } from "next/server";

import { log } from "@/lib/logger";
import { brandLogoResponse, readBrandLogo } from "@/server/services/brand-profile";
import { clientIp, consumeRateLimit, hashIp, RATE_LIMITS, rateLimitKeys } from "@/server/services/rate-limit";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(request: Request, { params }: { params: Promise<{ workspaceId: string }> }) {
  try {
    const ipHash = hashIp(clientIp(request.headers));
    if (!(await consumeRateLimit(rateLimitKeys.public(ipHash), RATE_LIMITS.public))) {
      return new NextResponse(null, { status: 429 });
    }
    const { workspaceId } = await params;
    if (!UUID_REGEX.test(workspaceId)) return new NextResponse(null, { status: 404 });
    return brandLogoResponse(await readBrandLogo(workspaceId));
  } catch (e) {
    log("error", "email.brand_logo_failed", { errorName: e instanceof Error ? e.name : "unknown" });
    return new NextResponse(null, { status: 500 });
  }
}

function methodNotAllowed() {
  return new NextResponse(null, { status: 405, headers: { Allow: "GET" } });
}
export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
