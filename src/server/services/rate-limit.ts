/**
 * Limitation de débit des routes publiques, partagée entre instances serverless (table `public_rate_limits`,
 * ADR 004 §8, spec Phase 2 §7). Fenêtre fixe, mise à jour par UNE requête `INSERT … ON CONFLICT DO UPDATE`.
 * Aucune IP en clair : la clé contient une empreinte HMAC-SHA256 de l'IP (`PUBLIC_HASH_SECRET`).
 */
import { lt, sql } from "drizzle-orm";

import { publicRateLimits } from "@/db/schema";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";

import { createHmac } from "node:crypto";

export const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;

/** Plafonds par fenêtre de 10 minutes. */
export const RATE_LIMITS = {
  /** Toutes routes publiques confondues, par IP (freine l'énumération d'adresses). */
  public: 300,
  /** Visites et démarrages, par IP et par quiz. */
  quizEvent: 60,
  /** Soumissions, par IP et par quiz. 30 et non 5 : un atelier sur un même Wi-Fi ou une IP partagée d'opérateur mobile ne doit pas bloquer de vraies répondantes (décision du 2026-11-29). */
  quizComplete: 30,
  /** Captures différées (événement `capture`, ADR 005 §4), par IP et par quiz. */
  quizCapture: 30,
} as const;

const PURGE_PROBABILITY = 0.01;

/** Empreinte de l'IP : HMAC-SHA256 (base64url). Secret absent ou trop court : erreur (fail secure). */
export function hashIp(ip: string): string {
  const secret = process.env.PUBLIC_HASH_SECRET;
  if (!secret || secret.length < 16) throw new Error("PUBLIC_HASH_SECRET manquant ou trop court");
  return createHmac("sha256", secret).update(ip).digest("base64url");
}

/** IP du client : premier élément de `x-forwarded-for` seulement derrière un proxy de confiance (`TRUST_PROXY=1`). */
export function clientIp(headers: Headers): string {
  if (process.env.TRUST_PROXY === "1") {
    const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return forwarded.slice(0, 64);
  }
  return "local";
}

export const rateLimitKeys = {
  public: (ipHash: string) => `public:${ipHash}`,
  quizEvent: (quizId: string, ipHash: string) => `quiz-event:${quizId}:${ipHash}`,
  quizComplete: (quizId: string, ipHash: string) => `quiz-complete:${quizId}:${ipHash}`,
  quizCapture: (quizId: string, ipHash: string) => `quiz-capture:${quizId}:${ipHash}`,
};

/**
 * Compte un appel pour `key` et indique s'il reste sous le plafond. Une fenêtre expirée repart à 1.
 * Purge des fenêtres de plus d'un jour à environ 1 % des appels.
 */
export async function consumeRateLimit(key: string, limit: number, windowMs = RATE_LIMIT_WINDOW_MS): Promise<boolean> {
  const expired = sql`${publicRateLimits.windowStartedAt} < now() - (${windowMs} * interval '1 millisecond')`;
  const [row] = await db
    .insert(publicRateLimits)
    .values({ key, hits: 1 })
    .onConflictDoUpdate({
      target: publicRateLimits.key,
      set: {
        hits: sql`case when ${expired} then 1 else ${publicRateLimits.hits} + 1 end`,
        windowStartedAt: sql`case when ${expired} then now() else ${publicRateLimits.windowStartedAt} end`,
      },
    })
    .returning({ hits: publicRateLimits.hits });

  if (Math.random() < PURGE_PROBABILITY) {
    db.delete(publicRateLimits)
      .where(lt(publicRateLimits.windowStartedAt, sql`now() - interval '1 day'`))
      .catch((e: unknown) =>
        log("warn", "rate_limit.purge_failed", { errorName: e instanceof Error ? e.name : "unknown" }),
      );
  }
  return (row?.hits ?? Number.POSITIVE_INFINITY) <= limit;
}
