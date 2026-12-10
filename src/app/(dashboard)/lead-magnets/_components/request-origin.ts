import { headers } from "next/headers";

/**
 * Origine publique de l'application (`https://hote`), pour afficher le lien du quiz et ses liens de partage.
 * Priorité à `BETTER_AUTH_URL` (adresse configurée), sinon en-têtes de la requête (proxy Traefik de Coolify inclus).
 */
export async function requestOrigin(): Promise<string> {
  const configured = process.env.BETTER_AUTH_URL;
  if (configured && /^https?:\/\//.test(configured)) return configured.replace(/\/+$/, "");
  const list = await headers();
  const host = list.get("x-forwarded-host") ?? list.get("host") ?? "localhost";
  const protocol = list.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  return `${protocol}://${host}`;
}
