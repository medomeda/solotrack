// Routes accessibles sans session
const PUBLIC_PATHS = ["/connexion", "/inscription", "/non-autorise"] as const;
// Pages réservées aux visiteurs : un utilisateur connecté en est renvoyé
const GUEST_ONLY_PATHS = ["/connexion", "/inscription"] as const;

const LOGIN_PATH = "/connexion";
/** Page d'accueil d'un utilisateur connecté (après connexion, inscription ou visite de « / »). */
export const HOME_PATH = "/tableau-de-bord";

function matchesPath(pathname: string, paths: readonly string[]): boolean {
  // Tolère le slash final ("/connexion/")
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return paths.includes(normalized);
}

const API_PREFIX = "/api/";
// Pages publiques des lead magnets (Phase 2, spec §7) : jamais redirigées, avec ou sans cookie.
const PUBLIC_PAGE_PREFIXES = ["/q/"] as const;
// Routes API publiques (Phase 2) : jamais 401 ; elles font leurs propres contrôles (Origin, taille, débit, Zod).
// Les webhooks Stripe (Phase 6) n'ont pas de cookie : leur exception devra être ajoutée avec son test.
const PUBLIC_API_PREFIXES = ["/api/public/"] as const;

function matchesPrefix(pathname: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => pathname.startsWith(prefix));
}

/** Décision du proxy : laisser passer, rediriger (pages) ou répondre 401 JSON (API). */
export type ProxyDecision = { type: "next" } | { type: "redirect"; path: string } | { type: "unauthorized" };

const NEXT: ProxyDecision = { type: "next" };

/**
 * Décision du proxy (fonction pure).
 * Contrôle optimiste : on ne regarde que la présence d'un cookie de session, pas sa validité.
 * La vraie vérification (session, appartenance, rôle) est faite par `getWorkspaceContext()`
 * dans les layouts, les Server Actions et les routes API.
 * Sans cookie : une page redirige vers /connexion, un appel `/api/*` reçoit un 401 JSON (jamais une redirection).
 */
export function resolveProxyDecision({
  pathname,
  hasSessionCookie,
}: {
  pathname: string;
  hasSessionCookie: boolean;
}): ProxyDecision {
  if (matchesPrefix(pathname, PUBLIC_API_PREFIXES) || matchesPrefix(pathname, PUBLIC_PAGE_PREFIXES)) return NEXT;
  if (pathname.startsWith(API_PREFIX) || pathname === "/api") {
    return hasSessionCookie ? NEXT : { type: "unauthorized" };
  }
  if (!hasSessionCookie) {
    return matchesPath(pathname, PUBLIC_PATHS) ? NEXT : { type: "redirect", path: LOGIN_PATH };
  }
  return matchesPath(pathname, GUEST_ONLY_PATHS) ? { type: "redirect", path: HOME_PATH } : NEXT;
}
