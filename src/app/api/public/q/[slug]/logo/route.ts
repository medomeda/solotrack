/**
 * GET /api/public/q/[slug]/logo : logo du profil de marque, uniquement pour un quiz PUBLIÉ (sinon 404, même
 * réponse pour un slug inconnu, un brouillon, un quiz dépublié ou archivé). Limite globale par IP (429).
 */
import { NextResponse } from "next/server";

import { log } from "@/lib/logger";
import { brandLogoResponse, readBrandLogo } from "@/server/services/brand-profile";
import { resolvePublishedQuiz } from "@/server/services/public-quiz";
import { clientIp, consumeRateLimit, hashIp, RATE_LIMITS, rateLimitKeys } from "@/server/services/rate-limit";

export async function GET(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  try {
    const ipHash = hashIp(clientIp(request.headers));
    if (!(await consumeRateLimit(rateLimitKeys.public(ipHash), RATE_LIMITS.public))) {
      return new NextResponse(null, { status: 429 });
    }
    const { slug } = await params;
    const quiz = await resolvePublishedQuiz(slug);
    if (!quiz) return new NextResponse(null, { status: 404 });
    return brandLogoResponse(await readBrandLogo(quiz.workspaceId));
  } catch (e) {
    log("error", "public_quiz.logo_failed", { errorName: e instanceof Error ? e.name : "unknown" });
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
