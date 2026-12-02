/**
 * POST /api/public/email/unsubscribe/[jeton] : désinscription « un clic » de la messagerie (RFC 8058, en-tête
 * `List-Unsubscribe-Post`). IMMÉDIATE. Réponse 200 identique pour tout jeton (valide, falsifié, inconnu) : aucune
 * information sur l'existence. `GET` (ouverture dans un navigateur, scanner de liens) n'a AUCUN effet : redirection vers la
 * page de confirmation en deux temps. Limitation de débit par empreinte d'IP.
 */
import { NextResponse } from "next/server";

import { log } from "@/lib/logger";
import { clientIp, consumeRateLimit, hashIp, RATE_LIMITS, rateLimitKeys } from "@/server/services/rate-limit";
import { unsubscribeByToken } from "@/server/services/unsubscribe";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const TOKEN_FORMAT = /^[A-Za-z0-9._-]{1,200}$/;

export async function POST(request: Request, { params }: { params: Promise<{ jeton: string }> }) {
  try {
    const ipHash = hashIp(clientIp(request.headers));
    if (!(await consumeRateLimit(rateLimitKeys.unsubscribeOneClick(ipHash), RATE_LIMITS.unsubscribeOneClick))) {
      return new NextResponse(null, { status: 429 });
    }
    const { jeton } = await params;
    await unsubscribeByToken(jeton, "one_click");
    return new NextResponse(null, { status: 200, headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    log("error", "email.unsubscribe_route_failed", { errorName: e instanceof Error ? e.name : "unknown" });
    return new NextResponse(null, { status: 500 });
  }
}

export async function GET(request: Request, { params }: { params: Promise<{ jeton: string }> }) {
  const { jeton } = await params;
  const target = TOKEN_FORMAT.test(jeton) ? `/desinscription/${encodeURIComponent(jeton)}` : "/desinscription/invalide";
  return NextResponse.redirect(new URL(target, request.url), 303);
}

function methodNotAllowed() {
  return new NextResponse(null, { status: 405, headers: { Allow: "GET, POST" } });
}
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
