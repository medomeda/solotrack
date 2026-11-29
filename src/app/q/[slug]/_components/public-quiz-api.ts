/**
 * Client de `POST /api/public/q/[slug]` (spec Phase 2 §7) : messages d'erreur en français, jamais de détail technique.
 */
import type { PublicQuizContent, QuizResultView } from "@/lib/quiz-engine";

import type { ContactPayload } from "./capture-validation";
import type { TrafficParams } from "./quiz-session";

export type PublicEventResponse<T> = { ok: true; data: T } | { ok: false; status: number; error: string };

export type StartResponse = { versionId: string; content?: PublicQuizContent & { title: string } };
/** `submissionId` : présent dans les modes « après le résultat » (capture différée, ADR 005 §4). */
export type CompleteResponse = { result: QuizResultView; submissionId?: string };

/** Capture différée réussie : résultat complet (listes et appel à l'action débloqués). */
export type CaptureResponse = { result: QuizResultView };

/** `contact` : exigé avant le résultat, absent après (le serveur refuse un bloc `contact` dans ces modes). */
export type CompletePayload = {
  sessionId: string;
  answerIds: string[];
  contact?: ContactPayload;
  website?: string;
} & TrafficParams;

export type CapturePayload = {
  sessionId: string;
  submissionId: string;
  contact: ContactPayload;
  website?: string;
};

export const NETWORK_ERROR = "Connexion impossible. Vérifiez votre réseau puis réessayez.";
export const GENERIC_ERROR = "Une erreur est survenue, réessayez.";

/** Capture refusée faute de participation capturable : déjà envoyée, autre onglet, ou résultat de plus de 24 h. */
export const CAPTURE_CLOSED_ERROR =
  "Vos coordonnées ne peuvent plus être enregistrées pour ce résultat : elles ont déjà été envoyées, ou le délai de 24 heures est dépassé.";

/** Message affiché selon le statut ; le message du serveur (déjà en français) n'est repris que pour 429. */
export function errorMessageFor(status: number, serverMessage: string | null): string {
  if (status === 0) return NETWORK_ERROR;
  if (status === 404) return "Ce quiz n'est plus disponible.";
  if (status === 429) return serverMessage ?? "Trop de tentatives, réessayez dans quelques minutes.";
  if (status === 413) return "Votre réponse est trop volumineuse. Raccourcissez les champs puis réessayez.";
  return GENERIC_ERROR;
}

async function post<T>(slug: string, body: Record<string, unknown>): Promise<PublicEventResponse<T>> {
  let response: Response;
  try {
    response = await fetch(`/api/public/q/${encodeURIComponent(slug)}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      cache: "no-store",
    });
  } catch {
    return { ok: false, status: 0, error: NETWORK_ERROR };
  }
  if (response.status === 204) return { ok: true, data: undefined as T };
  const json: unknown = await response.json().catch(() => null);
  if (response.ok && json !== null) return { ok: true, data: json as T };
  const serverMessage =
    typeof json === "object" && json !== null && "error" in json && typeof json.error === "string" ? json.error : null;
  return { ok: false, status: response.status, error: errorMessageFor(response.status, serverMessage) };
}

export function sendVisit(slug: string, sessionId: string, traffic: TrafficParams) {
  return post<undefined>(slug, { type: "visit", sessionId, ...traffic });
}

export function sendStart(slug: string, sessionId: string, renderedVersionId: string, traffic: TrafficParams) {
  return post<StartResponse>(slug, { type: "start", sessionId, renderedVersionId, ...traffic });
}

/** Fin du quiz (corps v2, ADR 005) : coordonnées regroupées dans `contact` en mode « avant le résultat ». */
export function sendComplete(slug: string, payload: CompletePayload) {
  return post<CompleteResponse>(slug, { type: "complete", ...payload });
}

/** Capture différée (modes « après le résultat ») ; 409 traduit en message dédié. */
export async function sendCapture(
  slug: string,
  payload: CapturePayload,
): Promise<PublicEventResponse<CaptureResponse>> {
  const response = await post<CaptureResponse>(slug, { type: "capture", ...payload });
  if (!response.ok && response.status === 409) return { ...response, error: CAPTURE_CLOSED_ERROR };
  return response;
}
