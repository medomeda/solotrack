/**
 * Progression de la répondante dans l'onglet (sessionStorage) : fonctions PURES, testées sans navigateur.
 * Rien de personnel n'est conservé : ni prénom ni e-mail, seulement l'identifiant de session anonyme, l'étape,
 * les identifiants de réponses choisies et le résultat déjà affiché.
 */
import { z } from "zod";

import { PUBLIC_SESSION_ID_REGEX } from "@/db/constants";
import type { PublicQuizContent, QuizResultView } from "@/lib/quiz-engine";
import type { QuizCaptureMode } from "@/server/schemas/quiz-content";

export type RunnerStep = "intro" | "question" | "capture" | "result";

/** Paramètres de trafic lus à l'arrivée, renvoyés avec `visit`, `start` et `complete`. */
export type TrafficParams = {
  utm?: { source?: string; medium?: string; campaign?: string; term?: string; content?: string };
  referrer?: string;
};

export type SavedProgress = {
  sessionId: string;
  step: RunnerStep;
  index: number;
  /** Réponse choisie par question : `{ [questionId]: answerId }`. */
  answers: Record<string, string>;
  /** Visite déjà comptée pour cette session (évite des requêtes inutiles au rechargement). */
  isVisitSent: boolean;
  /** Démarrage confirmé par le serveur. */
  isStarted: boolean;
  /** Instant (horloge du navigateur, ms) où le démarrage a été confirmé : sert au délai minimal avant l'envoi. */
  startedAt: number | null;
  traffic: TrafficParams;
  result: QuizResultView | null;
  /**
   * Capture après le résultat (ADR 005 §4) : identifiant de la participation terminée, renvoyé avec `capture`.
   * Identifiant anonyme non devinable : aucune coordonnée n'est jamais conservée dans l'onglet.
   */
  submissionId: string | null;
  /** Instant (horloge du navigateur, ms) où le résultat a été reçu : sert au délai minimal avant `capture`. */
  completedAt: number | null;
  /** Coordonnées enregistrées par le serveur (résultat complet reçu) : le formulaire n'est plus proposé. */
  isCaptured: boolean;
  /** « Non merci » (capture facultative) : le formulaire reste masqué, même après un rechargement. */
  isCaptureDismissed: boolean;
};

const SESSION_ID = new RegExp(PUBLIC_SESSION_ID_REGEX);

export function storageKeyOf(slug: string): string {
  return `quiz:${slug}`;
}

export function isValidSessionId(value: string): boolean {
  return SESSION_ID.test(value);
}

/** Identifiant de session anonyme (22 caractères base64url, 128 bits aléatoires). */
export function newSessionId(random: (bytes: Uint8Array) => Uint8Array = (b) => crypto.getRandomValues(b)): string {
  const bytes = random(new Uint8Array(16));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function emptyProgress(sessionId: string, traffic: TrafficParams): SavedProgress {
  return {
    sessionId,
    step: "intro",
    index: 0,
    answers: {},
    isVisitSent: false,
    isStarted: false,
    startedAt: null,
    traffic,
    result: null,
    submissionId: null,
    completedAt: null,
    isCaptured: false,
    isCaptureDismissed: false,
  };
}

const shortText = z.string().max(500);
const savedSchema = z.object({
  sessionId: z.string().regex(SESSION_ID),
  step: z.enum(["intro", "question", "capture", "result"]),
  index: z.number().int().min(0).max(100),
  answers: z.record(z.string().max(64), z.string().max(64)),
  isVisitSent: z.boolean(),
  isStarted: z.boolean(),
  startedAt: z.number().nullable(),
  traffic: z.object({
    utm: z
      .object({
        source: shortText.optional(),
        medium: shortText.optional(),
        campaign: shortText.optional(),
        term: shortText.optional(),
        content: shortText.optional(),
      })
      .optional(),
    referrer: shortText.optional(),
  }),
  result: z
    .object({
      title: z.string(),
      text: z.string(),
      // ADR 006 : score affiché (mode plages), absent d'une progression enregistrée avant → nul
      score: z.object({ total: z.number(), max: z.number() }).nullable().default(null),
      // Contrat v2 (ADR 005) : listes et appel à l'action, nuls tant que la capture obligatoire manque
      details: z
        .object({
          strengths: z.array(z.string()),
          improvements: z.array(z.string()),
          recommendations: z.array(z.string()),
          ctaLabel: z.string().nullable(),
          // Défense en profondeur : un lien enregistré dans l'onglet n'est jamais rendu s'il n'est pas http(s)
          ctaUrl: z
            .string()
            .regex(/^https?:\/\//i)
            .nullable(),
        })
        .nullable(),
    })
    .nullable(),
  // Champs ajoutés le 2026-11-29 : absents d'une progression enregistrée avant la refonte → valeurs par défaut
  submissionId: z.uuid().nullable().default(null),
  completedAt: z.number().nullable().default(null),
  isCaptured: z.boolean().default(false),
  isCaptureDismissed: z.boolean().default(false),
});

/** Lecture défensive : tout contenu absent, corrompu ou d'un autre format donne `null` (on repart de zéro). */
export function parseSavedProgress(raw: string | null): SavedProgress | null {
  if (!raw) return null;
  try {
    const parsed = savedSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function serializeProgress(progress: SavedProgress): string {
  return JSON.stringify(progress);
}

type Questions = PublicQuizContent["questions"];

/** Ne garde que les réponses qui existent encore dans le contenu affiché (bonne question, bonne réponse). */
export function sanitizeAnswers(answers: Record<string, string>, questions: Questions): Record<string, string> {
  const kept: Record<string, string> = {};
  for (const question of questions) {
    const answerId = answers[question.id];
    if (answerId && question.answers.some((answer) => answer.id === answerId)) kept[question.id] = answerId;
  }
  return kept;
}

/** Index de la première question sans réponse, `-1` si toutes sont répondues. */
export function firstUnansweredIndex(answers: Record<string, string>, questions: Questions): number {
  return questions.findIndex((question) => !answers[question.id]);
}

/** Le mode a-t-il un écran de capture entre les questions et le résultat ? (seulement « avant le résultat »). */
export function hasCaptureStep(mode: QuizCaptureMode): boolean {
  return mode === "before_result";
}

/**
 * Reprise après rechargement : réponses filtrées sur le contenu affiché, puis étape cohérente. On ne peut ni
 * dépasser une question sans réponse ni atteindre la capture sans avoir tout répondu. Dans les modes « après le
 * résultat », il n'y a pas d'écran de capture : on revient à la dernière question (envoi de la fin du quiz).
 */
export function restoreProgress(
  saved: SavedProgress,
  questions: Questions,
  mode: QuizCaptureMode = "before_result",
): SavedProgress {
  const answers = sanitizeAnswers(saved.answers, questions);
  const base = { ...saved, answers };
  if (saved.step === "result") {
    if (saved.result) return base;
    // Résultat perdu : on repasse par l'étape qui le produit
    return hasCaptureStep(mode)
      ? restoreProgress({ ...base, step: "capture" }, questions, mode)
      : restoreProgress({ ...base, step: "question", index: Math.max(0, questions.length - 1) }, questions, mode);
  }
  if (saved.step === "intro" || questions.length === 0) return { ...base, step: "intro", index: 0 };

  const missing = firstUnansweredIndex(answers, questions);
  if (saved.step === "capture") {
    if (missing !== -1) return { ...base, step: "question", index: missing };
    return hasCaptureStep(mode) ? { ...base, index: 0 } : { ...base, step: "question", index: questions.length - 1 };
  }
  const index = Math.min(saved.index, questions.length - 1);
  return { ...base, index: missing !== -1 && missing < index ? missing : index };
}

/** Identifiants des réponses dans l'ordre des questions ; `null` si une question n'a pas de réponse. */
export function orderedAnswerIds(answers: Record<string, string>, questions: Questions): string[] | null {
  const ids: string[] = [];
  for (const question of questions) {
    const answerId = answers[question.id];
    if (!answerId) return null;
    ids.push(answerId);
  }
  return ids;
}

/**
 * Progression affichée (0 à 100) : la capture compte comme une étape de plus que les questions quand elle précède
 * le résultat (`withCaptureStep`).
 */
export function progressPercent(
  step: RunnerStep,
  index: number,
  questionCount: number,
  withCaptureStep = true,
): number {
  if (step === "intro" || questionCount === 0) return 0;
  if (step === "result") return 100;
  const total = questionCount + (withCaptureStep ? 1 : 0);
  const done = step === "capture" ? questionCount : index;
  return Math.round((done / total) * 100);
}

/**
 * Délai minimal imposé par le serveur entre le démarrage et l'envoi : max(3 s, 1 s par question)
 * (`minimumCompletionDelayMs` de `public-quiz.ts`, recopié ici car ce module est côté serveur seulement),
 * plus une marge. Renvoie ce qu'il reste à attendre avant l'envoi, 0 si le délai est écoulé.
 */
export const COMPLETION_DELAY_MARGIN_MS = 400;

export function minimumCompletionDelayMs(questionCount: number): number {
  return Math.max(3000, 1000 * questionCount);
}

export function remainingDelayMs(startedAt: number | null, now: number, questionCount: number): number {
  const required = minimumCompletionDelayMs(questionCount) + COMPLETION_DELAY_MARGIN_MS;
  if (startedAt === null) return required;
  return Math.max(0, startedAt + required - now);
}

/**
 * Délai minimal imposé par le serveur entre la fin du quiz et la capture différée : 2 s (`CAPTURE_MIN_DELAY_MS` de
 * `public-quiz.ts`), plus une marge. L'instant de référence est la RÉCEPTION du résultat par le navigateur, postérieure
 * à `completed_at` en base : attendre ce délai sur l'horloge du navigateur suffit, quelle que soit la dérive des horloges.
 */
export const CAPTURE_MIN_DELAY_MS = 2000;

export function remainingCaptureDelayMs(completedAt: number | null, now: number): number {
  const required = CAPTURE_MIN_DELAY_MS + COMPLETION_DELAY_MARGIN_MS;
  if (completedAt === null) return required;
  return Math.max(0, Math.min(required, completedAt + required - now));
}

/** Le formulaire de capture différée est-il à proposer sous le résultat ? */
export function shouldOfferCapture(progress: SavedProgress, mode: QuizCaptureMode): boolean {
  if (hasCaptureStep(mode) || progress.step !== "result" || !progress.result) return false;
  if (progress.submissionId === null || progress.isCaptured) return false;
  return !(mode === "after_result_optional" && progress.isCaptureDismissed);
}
