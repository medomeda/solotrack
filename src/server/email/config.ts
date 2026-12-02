/**
 * Configuration d'envoi lue dans l'environnement (ADR 008 §9, §16). Lue à chaque appel (aucun état global) : les tests
 * modifient `process.env` ; aucune valeur secrète n'est jamais journalisée.
 */
import { EMAIL_DEFAULT_DAILY_LIMIT, EMAIL_DEFAULT_MONTHLY_LIMIT } from "@/db/constants";

export const EMAIL_TRANSPORT_MODES = ["simulated", "allowlist", "resend"] as const;
export type EmailTransportMode = (typeof EMAIL_TRANSPORT_MODES)[number];

/** Adresse d'envoi de repli (mode simulé uniquement) : domaine réservé, jamais joignable. */
export const FALLBACK_FROM_ADDRESS = "envoi@mail.invalid";

export type EmailEnv = {
  /** Mode demandé par `EMAIL_TRANSPORT` (`simulated` si absent ou inconnu). */
  requestedMode: EmailTransportMode;
  /** Mode réellement appliqué : un mode réel sans clé ou sans adresse d'envoi retombe en `simulated`. */
  effectiveMode: EmailTransportMode;
  /** Vrai si un mode réel a été demandé mais que la configuration manque (bandeau « mode simulé »). */
  isFallbackToSimulated: boolean;
  /** Adresse d'envoi technique (domaine vérifié chez Resend), identique pour tous les workspaces. */
  fromAddress: string;
  /** Adresses exactes ou `@domaine`, en minuscules (mode `allowlist`). */
  allowlist: string[];
  apiKey: string | null;
  /** Bornes de la plateforme sur les plafonds du workspace. */
  dailyLimitMax: number;
  monthlyLimitMax: number;
};

function positiveInt(raw: string | undefined, fallback: number): number {
  if (!raw || !/^\d+$/.test(raw.trim())) return fallback;
  const value = Number(raw.trim());
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
}

export function parseAllowlist(raw: string | undefined): string[] {
  return (raw ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
}

export function readEmailEnv(env: NodeJS.ProcessEnv = process.env): EmailEnv {
  const requested = (env.EMAIL_TRANSPORT ?? "simulated").trim().toLowerCase();
  const requestedMode: EmailTransportMode = EMAIL_TRANSPORT_MODES.find((mode) => mode === requested) ?? "simulated";
  const apiKey = env.RESEND_API_KEY?.trim() || null;
  const configuredFrom = env.EMAIL_FROM_ADDRESS?.trim() || null;

  const isRealRequested = requestedMode !== "simulated";
  const isRealPossible = apiKey !== null && configuredFrom !== null;
  const effectiveMode: EmailTransportMode = isRealRequested && isRealPossible ? requestedMode : "simulated";

  const dailyLimitMax = positiveInt(env.EMAIL_DAILY_LIMIT_MAX, EMAIL_DEFAULT_DAILY_LIMIT);
  return {
    requestedMode,
    effectiveMode,
    isFallbackToSimulated: isRealRequested && !isRealPossible,
    fromAddress: configuredFrom ?? FALLBACK_FROM_ADDRESS,
    allowlist: parseAllowlist(env.EMAIL_ALLOWLIST),
    apiKey,
    dailyLimitMax,
    monthlyLimitMax: Math.max(positiveInt(env.EMAIL_MONTHLY_LIMIT_MAX, EMAIL_DEFAULT_MONTHLY_LIMIT), dailyLimitMax),
  };
}

/**
 * URL de base de l'application (liens de désinscription, logo) : `BETTER_AUTH_URL`, sans slash final.
 * Absente ou illisible : repli sur le port de développement (jamais une adresse arbitraire).
 */
export function appBaseUrl(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.BETTER_AUTH_URL?.trim();
  if (configured) {
    try {
      const url = new URL(configured);
      return `${url.protocol}//${url.host}`;
    } catch {
      // repli ci-dessous
    }
  }
  return "http://localhost:3090";
}
