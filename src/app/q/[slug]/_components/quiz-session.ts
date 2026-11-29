/**
 * Progression de la répondante dans l'onglet (sessionStorage) : fonctions PURES, testées sans navigateur.
 * Rien de personnel n'est conservé : ni prénom ni e-mail, seulement l'identifiant de session anonyme, l'étape,
 * les identifiants de réponses choisies et le résultat déjà affiché.
 */
import { z } from "zod";

import { PUBLIC_SESSION_ID_REGEX } from "@/db/constants";
import type { PublicQuizContent, QuizResultView } from "@/lib/quiz-engine";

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
      ctaLabel: z.string().nullable(),
      ctaUrl: z.string().nullable(),
    })
    .nullable(),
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

/**
 * Reprise après rechargement : réponses filtrées sur le contenu affiché, puis étape cohérente. On ne peut ni
 * dépasser une question sans réponse ni atteindre la capture sans avoir tout répondu.
 */
export function restoreProgress(saved: SavedProgress, questions: Questions): SavedProgress {
  const answers = sanitizeAnswers(saved.answers, questions);
  const base = { ...saved, answers };
  if (saved.step === "result") return saved.result ? base : { ...base, step: "capture", index: 0 };
  if (saved.step === "intro" || questions.length === 0) return { ...base, step: "intro", index: 0 };

  const missing = firstUnansweredIndex(answers, questions);
  if (saved.step === "capture") {
    return missing === -1 ? { ...base, index: 0 } : { ...base, step: "question", index: missing };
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

/** Progression affichée (0 à 100) : la capture compte comme une étape de plus que les questions. */
export function progressPercent(step: RunnerStep, index: number, questionCount: number): number {
  if (step === "intro" || questionCount === 0) return 0;
  if (step === "result") return 100;
  const total = questionCount + 1;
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
