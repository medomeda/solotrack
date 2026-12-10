/**
 * Contrôle des variables d'environnement au démarrage du conteneur (ADR 010 §3.1).
 * Fonction pure : renvoie les NOMS des variables fautives, jamais leurs valeurs (security.md §3).
 * Appelée par `registerNode()` (src/instrumentation-node.ts) quand `APP_STARTUP_CHECKS=1` (fixée dans l'image Docker) :
 * un `next start` local (E2E, recette) n'est pas concerné.
 */
import { z } from "zod";

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1"]);

/**
 * Adresse publique : `https://…` sans barre finale ni chemin. `http://` toléré pour localhost seulement
 * (test local de l'image, `docker-compose.local.yml`), jamais pour un domaine public.
 */
function isValidPublicUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (value.endsWith("/")) return false;
  if (url.pathname !== "/" || url.search || url.hash || url.username || url.password) return false;
  if (url.protocol === "https:") return true;
  return url.protocol === "http:" && LOCAL_HOSTS.has(url.hostname);
}

function isPostgresUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return (url.protocol === "postgresql:" || url.protocol === "postgres:") && url.hostname.length > 0;
  } catch {
    return false;
  }
}

const secret = (min: number) => z.string().trim().min(min);

const envSchema = z
  .object({
    DATABASE_URL: z.string().refine(isPostgresUrl),
    BETTER_AUTH_SECRET: secret(32),
    BETTER_AUTH_URL: z.string().refine(isValidPublicUrl),
    PUBLIC_HASH_SECRET: secret(16),
    UNSUBSCRIBE_SECRET: secret(32),
    CRON_SECRET: secret(16),
    // `allowlist` (envoi réel limité aux adresses de EMAIL_ALLOWLIST) est permis en production pendant la bêta
    // (amendement de l'ADR 008 du 2026-12-10) : il exige la clé Resend, l'expéditeur et une liste non vide, et le
    // démarrage le signale dans les journaux. Même normalisation que `readEmailEnv` (src/server/email/config.ts).
    EMAIL_TRANSPORT: z
      .string()
      .trim()
      .toLowerCase()
      .pipe(z.enum(["simulated", "allowlist", "resend"]))
      .optional(),
    RESEND_API_KEY: z.string().optional(),
    EMAIL_FROM_ADDRESS: z.string().optional(),
    EMAIL_ALLOWLIST: z.string().optional(),
  })
  .superRefine((env, ctx) => {
    if (env.EMAIL_TRANSPORT === "allowlist" && !env.EMAIL_ALLOWLIST?.split(",").some((entry) => entry.trim())) {
      ctx.addIssue({ code: "custom", path: ["EMAIL_ALLOWLIST"], message: "requis" });
    }
    if (env.EMAIL_TRANSPORT !== "resend" && env.EMAIL_TRANSPORT !== "allowlist") return;
    if (!env.RESEND_API_KEY?.trim()) ctx.addIssue({ code: "custom", path: ["RESEND_API_KEY"], message: "requis" });
    if (!z.email().safeParse(env.EMAIL_FROM_ADDRESS?.trim() ?? "").success) {
      ctx.addIssue({ code: "custom", path: ["EMAIL_FROM_ADDRESS"], message: "requis" });
    }
  });

export type EnvCheckResult = { ok: true } | { ok: false; invalidVariables: string[] };

/** Valide l'environnement de production. Une variable vide compte comme absente. */
export function checkProductionEnv(env: NodeJS.ProcessEnv): EnvCheckResult {
  const input: Record<string, string | undefined> = {};
  for (const key of [
    "DATABASE_URL",
    "BETTER_AUTH_SECRET",
    "BETTER_AUTH_URL",
    "PUBLIC_HASH_SECRET",
    "UNSUBSCRIBE_SECRET",
    "CRON_SECRET",
    "EMAIL_TRANSPORT",
    "RESEND_API_KEY",
    "EMAIL_FROM_ADDRESS",
    "EMAIL_ALLOWLIST",
  ]) {
    const value = env[key];
    input[key] = value === undefined || value === "" ? undefined : value;
  }
  const parsed = envSchema.safeParse(input);
  if (parsed.success) return { ok: true };
  const names = new Set(parsed.error.issues.map((issue) => String(issue.path[0] ?? "inconnue")));
  return { ok: false, invalidVariables: [...names].sort() };
}

/** Lève une erreur listant les noms des variables fautives (le démarrage s'arrête). */
export function assertProductionEnv(env: NodeJS.ProcessEnv): void {
  const result = checkProductionEnv(env);
  if (!result.ok) {
    throw new Error(
      `Variables d'environnement absentes ou invalides : ${result.invalidVariables.join(", ")} (voir docs/DEPLOIEMENT_COOLIFY.md)`,
    );
  }
}
