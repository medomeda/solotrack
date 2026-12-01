/**
 * Hôtes de la plateforme (ignorés comme référents par `resolveChannel`, ADR 007 §3) : hôte de `BETTER_AUTH_URL`,
 * variable déjà existante. Vide si elle est absente ou illisible. À n'appeler que côté serveur.
 */
export function getOwnHosts(): string[] {
  const configured = process.env.BETTER_AUTH_URL;
  if (!configured) return [];
  try {
    const host = new URL(configured).hostname.toLowerCase().replace(/^www\./, "");
    return host ? [host] : [];
  } catch {
    return [];
  }
}
