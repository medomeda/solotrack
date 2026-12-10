/**
 * GET /api/cron/email-dispatch : traitement de la file d'e-mails (ADR 008 §10). Exige `Authorization: Bearer <CRON_SECRET>`
 * (comparaison en temps constant) ; secret absent ou différent : 401 sans détail. Appelée toutes les 5 minutes par la tâche
 * planifiée Coolify, depuis le conteneur lui-même (ADR 010 §5). Hors proxy : cette route fait son propre contrôle.
 * `maxDuration` est sans effet sur un serveur Node autonome (conservé, inoffensif).
 */

import { NextResponse } from "next/server";

import { log } from "@/lib/logger";
import { dispatchEmails } from "@/server/services/email-dispatch";

import { createHash, timingSafeEqual } from "node:crypto";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Empreintes de longueur fixe comparées en temps constant : la longueur du secret ne fuit pas. */
function isAuthorized(header: string | null): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16 || !header) return false;
  const expected = createHash("sha256").update(`Bearer ${secret}`).digest();
  const given = createHash("sha256").update(header).digest();
  return timingSafeEqual(expected, given);
}

export async function GET(request: Request) {
  if (!isAuthorized(request.headers.get("authorization"))) return new Response(null, { status: 401 });
  try {
    const summary = await dispatchEmails({ deadlineMs: 50_000 });
    return NextResponse.json({ success: true, data: summary }, { headers: { "Cache-Control": "no-store" } });
  } catch (e) {
    log("error", "email.cron.failed", { errorName: e instanceof Error ? e.name : "unknown" });
    return NextResponse.json({ success: false, error: "Erreur serveur", code: "INTERNAL" }, { status: 500 });
  }
}

function methodNotAllowed() {
  return new Response(null, { status: 405, headers: { Allow: "GET" } });
}
export const POST = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
