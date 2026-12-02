"use server";

/**
 * Actions PUBLIQUES de la page `/desinscription/[jeton]` (aucune session : le jeton signé fait foi, ADR 008 §11).
 * Entrée : `FormData` avec le champ `token`. Limitation de débit par IP. Après l'action, redirection vers la page avec
 * `?etat=` (`desinscrit` | `deja` | `reabonne` | `refuse` | `test` | `limite` | `erreur`) : jamais d'information sur la validité du jeton.
 */
import { headers } from "next/headers";
import { redirect } from "next/navigation";

import { log } from "@/lib/logger";
import { clientIp, consumeRateLimit, hashIp, RATE_LIMITS, rateLimitKeys } from "@/server/services/rate-limit";
import { resubscribeByToken, unsubscribeByToken } from "@/server/services/unsubscribe";

const UNSUBSCRIBE_STATES = {
  invalid: "invalide",
  test: "test",
  unsubscribed: "desinscrit",
  already_unsubscribed: "deja",
} as const;
const RESUBSCRIBE_STATES = {
  invalid: "invalide",
  test: "test",
  resubscribed: "reabonne",
  unchanged: "reabonne",
  refused_complaint: "refuse",
} as const;

const TOKEN_FORMAT = /^[A-Za-z0-9._-]{1,200}$/;

function tokenOf(form: FormData): string | null {
  const value = form.get("token");
  return typeof value === "string" && TOKEN_FORMAT.test(value) ? value : null;
}

async function isRateLimited(): Promise<boolean> {
  const ipHash = hashIp(clientIp(await headers()));
  return !(await consumeRateLimit(rateLimitKeys.unsubscribe(ipHash), RATE_LIMITS.unsubscribe));
}

function back(token: string, state: string): never {
  redirect(`/desinscription/${encodeURIComponent(token)}?etat=${state}`);
}

/** Deuxième temps de la désinscription du pied de page : le bouton « Me désinscrire ». */
export async function unsubscribeAction(form: FormData): Promise<void> {
  const token = tokenOf(form);
  if (!token) redirect("/desinscription/invalide");
  let state: string;
  try {
    if (await isRateLimited()) back(token, "limite");
    const outcome = await unsubscribeByToken(token, "link");
    state = UNSUBSCRIBE_STATES[outcome];
  } catch (e) {
    if (e instanceof Error && e.message === "NEXT_REDIRECT") throw e;
    log("error", "email.unsubscribe_action_failed", { errorName: e instanceof Error ? e.name : "unknown" });
    state = "erreur";
  }
  back(token, state);
}

/** « Se réabonner » par le contact lui-même (refusé après une plainte). */
export async function resubscribeAction(form: FormData): Promise<void> {
  const token = tokenOf(form);
  if (!token) redirect("/desinscription/invalide");
  let state: string;
  try {
    if (await isRateLimited()) back(token, "limite");
    const outcome = await resubscribeByToken(token);
    state = RESUBSCRIBE_STATES[outcome];
  } catch (e) {
    if (e instanceof Error && e.message === "NEXT_REDIRECT") throw e;
    log("error", "email.resubscribe_action_failed", { errorName: e instanceof Error ? e.name : "unknown" });
    state = "erreur";
  }
  back(token, state);
}
