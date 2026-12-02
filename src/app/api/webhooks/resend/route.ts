/**
 * POST /api/webhooks/resend : événements Resend (délivré, rebond, plainte, échec, clic, ouverture). ADR 008 §8.
 * Ordre STRICT : méthode -> corps BRUT (`req.text()`) -> secret présent (503 sinon) -> signature Svix et horodatage
 * (400 sinon, aucune lecture de base, compte d'échecs par IP) -> JSON + Zod -> UNE transaction (événement + effet,
 * idempotent par `svix-id`). Message inconnu, type non géré, ouverture désactivée : 200 sans écriture.
 */
import { NextResponse } from "next/server";

import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import { verifySvixSignature } from "@/server/email/webhook-signature";
import { applyResendEvent, resendEventSchema } from "@/server/services/email-webhook";
import { clientIp, consumeRateLimit, hashIp, RATE_LIMITS, rateLimitKeys } from "@/server/services/rate-limit";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 256 * 1024;

/** Échec de signature : compte par empreinte d'IP (429 au-delà du plafond), sinon 400 sans corps utile. */
async function rejectInvalid(request: Request): Promise<Response> {
  try {
    const ipHash = hashIp(clientIp(request.headers));
    if (!(await consumeRateLimit(rateLimitKeys.webhookInvalid(ipHash), RATE_LIMITS.webhookInvalid))) {
      return new Response(null, { status: 429 });
    }
  } catch (e) {
    log("warn", "email.webhook.rate_limit_unavailable", { errorName: e instanceof Error ? e.name : "unknown" });
  }
  return new Response(null, { status: 400 });
}

export async function POST(request: Request) {
  // Corps annoncé trop gros : refusé avant toute lecture (aucune mémoire ni calcul de signature gaspillés)
  if (Number(request.headers.get("content-length") ?? 0) > MAX_BODY_BYTES) return new Response(null, { status: 413 });
  const body = await request.text();
  const secret = process.env.RESEND_WEBHOOK_SECRET;
  if (!secret) {
    log("error", "email.webhook.secret_missing");
    return new Response(null, { status: 503 });
  }
  const isSigned = verifySvixSignature({
    secret,
    id: request.headers.get("svix-id"),
    timestamp: request.headers.get("svix-timestamp"),
    signatureHeader: request.headers.get("svix-signature"),
    body,
  });
  if (!isSigned) return rejectInvalid(request);
  // Signature valide : seulement maintenant on lit la charge utile
  if (body.length > MAX_BODY_BYTES) return new Response(null, { status: 400 });

  let json: unknown;
  try {
    json = JSON.parse(body);
  } catch {
    return new Response(null, { status: 400 });
  }
  const parsed = resendEventSchema.safeParse(json);
  // Événement valide mais d'un type sans `email_id` (domaine, contact…) : acquitté, rien à faire
  if (!parsed.success) return new Response(null, { status: 200 });

  const svixId = request.headers.get("svix-id") as string;
  try {
    const outcome = await db.transaction((tx) => applyResendEvent(tx, svixId, parsed.data));
    return NextResponse.json({ received: true, outcome }, { status: 200 });
  } catch (e) {
    // Erreur de base : 500, Resend rejoue (l'idempotence protège)
    log("error", "email.webhook.failed", { errorName: e instanceof Error ? e.name : "unknown" });
    return new Response(null, { status: 500 });
  }
}

function methodNotAllowed() {
  return new Response(null, { status: 405, headers: { Allow: "POST" } });
}
export const GET = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
