/**
 * POST /api/public/q/[slug] : événements de la page publique du quiz (SANS session), spec Phase 2 §7.
 *
 * Corps JSON strict (`publicQuizEventSchema`) :
 *   - `{ type: "visit", sessionId, utm?, referrer? }` -> 204 (une visite par session)
 *   - `{ type: "start", sessionId, renderedVersionId, utm?, referrer? }` -> 200 `{ versionId, content? }`
 *     (`content` joint si la participation est sur une autre version que celle affichée)
 *   - `{ type: "complete", sessionId, answerIds, contact?, website?, utm?, referrer? }` (ADR 005 §4)
 *     -> 200 `{ result }` en mode « avant le résultat » (`contact` exigé) ;
 *     -> 200 `{ result, submissionId }` dans les modes « après le résultat » (`contact` refusé, aucune écriture CRM ;
 *        `result.details` nul en « après, obligatoire »). Jamais de profil ni de score acceptés ou renvoyés.
 *   - `{ type: "capture", sessionId, submissionId, contact, website? }` -> 200 `{ result }` (résultat complet) ;
 *     409 si la participation est introuvable, d'une autre session, déjà capturée ou terminée depuis plus de 24 h.
 * Ordre des contrôles : méthode (405) -> Content-Type JSON (415) -> Origin = application (403) -> limite globale par IP
 *   (429) -> taille ≤ 16 Ko (413) -> JSON + Zod (400) -> quiz publié (404) -> limite par IP et par quiz (429) -> service.
 * Erreurs : `{ success: false, error }`, message générique, jamais de détail interne.
 */
import { NextResponse } from "next/server";

import { log } from "@/lib/logger";
import { scheduleDispatch } from "@/server/email/schedule-dispatch";
import { PUBLIC_EVENT_MAX_BYTES, publicQuizEventSchema } from "@/server/schemas/public-quiz";
import {
  captureQuizSubmission,
  completeQuizSubmission,
  recordQuizVisit,
  resolvePublishedQuiz,
  startQuizSubmission,
} from "@/server/services/public-quiz";
import { clientIp, consumeRateLimit, hashIp, RATE_LIMITS, rateLimitKeys } from "@/server/services/rate-limit";

export const dynamic = "force-dynamic";

const GENERIC_ERROR = "Une erreur est survenue, réessayez";
const MESSAGES = {
  400: GENERIC_ERROR,
  403: "Origine non autorisée",
  404: "Ce quiz n'est pas disponible",
  405: "Méthode non autorisée",
  409: GENERIC_ERROR,
  413: "Requête trop volumineuse",
  415: "Type de contenu non supporté",
  429: "Trop de requêtes, réessayez dans quelques minutes",
  500: GENERIC_ERROR,
} as const;
type ErrorStatus = keyof typeof MESSAGES;

function error(status: ErrorStatus, headers?: HeadersInit) {
  return NextResponse.json(
    { success: false, error: MESSAGES[status] },
    { status, headers: { "Cache-Control": "no-store", ...headers } },
  );
}

/** Origine de l'application (BETTER_AUTH_URL) ; toute autre origine, ou son absence, est refusée. */
function isAllowedOrigin(origin: string | null): boolean {
  const appUrl = process.env.BETTER_AUTH_URL;
  if (!origin || !appUrl) return false;
  try {
    return new URL(appUrl).origin === origin;
  } catch {
    return false;
  }
}

/** Lit le corps en s'arrêtant au-delà de la limite (un `Content-Length` absent ou mensonger ne suffit pas). */
async function readBoundedBody(request: Request, maxBytes: number): Promise<string | null> {
  if (!request.body) return "";
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

export async function POST(request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const contentType = request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase();
  if (contentType !== "application/json") return error(415);
  if (!isAllowedOrigin(request.headers.get("origin"))) return error(403);

  try {
    const ipHash = hashIp(clientIp(request.headers));
    if (!(await consumeRateLimit(rateLimitKeys.public(ipHash), RATE_LIMITS.public))) return error(429);

    const declaredLength = Number(request.headers.get("content-length") ?? 0);
    if (declaredLength > PUBLIC_EVENT_MAX_BYTES) return error(413);
    const raw = await readBoundedBody(request, PUBLIC_EVENT_MAX_BYTES);
    if (raw === null) return error(413);

    let body: unknown;
    try {
      body = JSON.parse(raw);
    } catch {
      return error(400);
    }
    const parsed = publicQuizEventSchema.safeParse(body);
    if (!parsed.success) return error(400);
    const event = parsed.data;

    const { slug } = await params;
    const quiz = await resolvePublishedQuiz(slug);
    if (!quiz) return error(404);

    const limits = {
      complete: { key: rateLimitKeys.quizComplete(quiz.quizId, ipHash), max: RATE_LIMITS.quizComplete },
      capture: { key: rateLimitKeys.quizCapture(quiz.quizId, ipHash), max: RATE_LIMITS.quizCapture },
      visit: { key: rateLimitKeys.quizEvent(quiz.quizId, ipHash), max: RATE_LIMITS.quizEvent },
      start: { key: rateLimitKeys.quizEvent(quiz.quizId, ipHash), max: RATE_LIMITS.quizEvent },
    } as const;
    const limit = limits[event.type];
    const allowed = await consumeRateLimit(limit.key, limit.max);
    if (!allowed) return error(429);

    switch (event.type) {
      case "visit":
        await recordQuizVisit(quiz, event);
        return new NextResponse(null, { status: 204, headers: { "Cache-Control": "no-store" } });
      case "start":
        return NextResponse.json(await startQuizSubmission(quiz, event), { headers: { "Cache-Control": "no-store" } });
      case "complete": {
        const outcome = await completeQuizSubmission(quiz, event);
        // Inscription à une Séquence : premier e-mail via la file (workspace du quiz résolu par le serveur)
        if (outcome.ok && outcome.enrolled > 0) scheduleDispatch(quiz.workspaceId, 20_000);
        if (outcome.ok) {
          const body = outcome.submissionId
            ? { result: outcome.result, submissionId: outcome.submissionId }
            : { result: outcome.result };
          return NextResponse.json(body, { headers: { "Cache-Control": "no-store" } });
        }
        const status = { NO_SUBMISSION: 409, BOT: 400, INVALID: 400, INTERNAL: 500 } as const;
        return error(status[outcome.reason]);
      }
      case "capture": {
        const outcome = await captureQuizSubmission(quiz, event);
        if (outcome.ok && outcome.enrolled > 0) scheduleDispatch(quiz.workspaceId, 20_000);
        if (outcome.ok) {
          return NextResponse.json({ result: outcome.result }, { headers: { "Cache-Control": "no-store" } });
        }
        const status = { NOT_CAPTURABLE: 409, BOT: 400, INVALID: 400, INTERNAL: 500 } as const;
        return error(status[outcome.reason]);
      }
    }
  } catch (e) {
    log("error", "public_quiz.route_failed", { errorName: e instanceof Error ? e.name : "unknown" });
    return error(500);
  }
}

function methodNotAllowed() {
  return error(405, { Allow: "POST" });
}

export const GET = methodNotAllowed;
export const PUT = methodNotAllowed;
export const PATCH = methodNotAllowed;
export const DELETE = methodNotAllowed;
export const OPTIONS = methodNotAllowed;
export const HEAD = methodNotAllowed;
