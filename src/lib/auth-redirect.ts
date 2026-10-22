// Routes accessibles sans session
const PUBLIC_PATHS = ["/connexion", "/inscription", "/non-autorise"] as const;
// Pages réservées aux visiteurs : un utilisateur connecté en est renvoyé
const GUEST_ONLY_PATHS = ["/connexion", "/inscription"] as const;

const LOGIN_PATH = "/connexion";
const HOME_PATH = "/contacts";

function matchesPath(pathname: string, paths: readonly string[]): boolean {
  // Tolère le slash final ("/connexion/")
  const normalized = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return paths.includes(normalized);
}

/**
 * Décision de redirection du proxy (fonction pure).
 * Contrôle optimiste : on ne regarde que la présence d'un cookie de session, pas sa validité.
 * La vraie vérification (session, appartenance, rôle) est faite par `getWorkspaceContext()`.
 *
 * @returns le chemin de redirection, ou `null` pour laisser passer la requête.
 */
export function resolveAuthRedirect({
  pathname,
  hasSessionCookie,
}: {
  pathname: string;
  hasSessionCookie: boolean;
}): string | null {
  if (!hasSessionCookie) {
    return matchesPath(pathname, PUBLIC_PATHS) ? null : LOGIN_PATH;
  }
  return matchesPath(pathname, GUEST_ONLY_PATHS) ? HOME_PATH : null;
}
