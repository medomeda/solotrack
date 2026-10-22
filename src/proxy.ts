import { type NextRequest, NextResponse } from "next/server";

import { getSessionCookie } from "better-auth/cookies";

import { resolveProxyDecision } from "@/lib/auth-redirect";
import { fail } from "@/lib/result";

/**
 * Proxy Next.js 16 (ex-middleware) : contrôle OPTIMISTE de l'accès.
 * Il vérifie seulement la présence du cookie de session, jamais sa validité : un cookie forgé passe ici.
 * La vraie vérification (session, appartenance au workspace, rôle) reste dans `getWorkspaceContext()`,
 * appelée par le layout du dashboard, chaque Server Action et chaque route API.
 * Sans cookie : pages -> redirection vers /connexion ; `/api/*` -> 401 JSON.
 */
export function proxy(request: NextRequest) {
  const decision = resolveProxyDecision({
    pathname: request.nextUrl.pathname,
    hasSessionCookie: getSessionCookie(request) !== null,
  });

  if (decision.type === "redirect") return NextResponse.redirect(new URL(decision.path, request.url));
  if (decision.type === "unauthorized") return NextResponse.json(fail("UNAUTHORIZED"), { status: 401 });
  return NextResponse.next();
}

export const config = {
  // Exclut les ressources statiques et les routes BetterAuth (/api/auth)
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
