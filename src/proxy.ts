import { type NextRequest, NextResponse } from "next/server";

import { getSessionCookie } from "better-auth/cookies";

import { resolveAuthRedirect } from "@/lib/auth-redirect";

/**
 * Proxy Next.js 16 (ex-middleware) : contrôle OPTIMISTE de l'accès.
 * Il vérifie seulement la présence du cookie de session, jamais sa validité : un cookie forgé passe ici.
 * La vraie vérification (session, appartenance au workspace, rôle) reste dans `getWorkspaceContext()`,
 * appelée par le layout du dashboard et par chaque Server Action.
 */
export function proxy(request: NextRequest) {
  const redirectPath = resolveAuthRedirect({
    pathname: request.nextUrl.pathname,
    hasSessionCookie: getSessionCookie(request) !== null,
  });

  if (redirectPath) return NextResponse.redirect(new URL(redirectPath, request.url));
  return NextResponse.next();
}

export const config = {
  // Exclut les ressources statiques et les routes BetterAuth (/api/auth)
  matcher: ["/((?!api/auth|_next/static|_next/image|favicon.ico|robots.txt).*)"],
};
