import { describe, expect, it } from "vitest";

import type { PublicQuizContent } from "@/lib/quiz-engine";
import { minimumCompletionDelayMs as serverDelay } from "@/server/services/public-quiz";

import {
  COMPLETION_DELAY_MARGIN_MS,
  emptyProgress,
  isValidSessionId,
  minimumCompletionDelayMs,
  newSessionId,
  orderedAnswerIds,
  parseSavedProgress,
  progressPercent,
  remainingDelayMs,
  restoreProgress,
  type SavedProgress,
  sanitizeAnswers,
  serializeProgress,
  storageKeyOf,
} from "./quiz-session";

const questions: PublicQuizContent["questions"] = [
  {
    id: "q1",
    text: "Question 1",
    answers: [
      { id: "a1", text: "A" },
      { id: "b1", text: "B" },
    ],
  },
  {
    id: "q2",
    text: "Question 2",
    answers: [
      { id: "a2", text: "A" },
      { id: "b2", text: "B" },
    ],
  },
  {
    id: "q3",
    text: "Question 3",
    answers: [
      { id: "a3", text: "A" },
      { id: "b3", text: "B" },
    ],
  },
];

const SESSION = "s_0123456789abcdef0123";

function saved(overrides: Partial<SavedProgress> = {}): SavedProgress {
  return { ...emptyProgress(SESSION, {}), ...overrides };
}

describe("identifiant de session", () => {
  it("génère un identifiant conforme au format attendu par le serveur", () => {
    for (let i = 0; i < 20; i++) expect(isValidSessionId(newSessionId())).toBe(true);
    expect(newSessionId()).not.toBe(newSessionId());
  });

  it("est déterministe pour une source d'aléa donnée (base64url, sans remplissage)", () => {
    const id = newSessionId((bytes) => bytes.fill(255));
    expect(id).toBe("_____________________w");
    expect(id).toHaveLength(22);
  });

  it("refuse un format inattendu", () => {
    expect(isValidSessionId("court")).toBe(false);
    expect(isValidSessionId("avec espace 0123456789")).toBe(false);
  });

  it("clé de stockage propre à chaque quiz", () => {
    expect(storageKeyOf("talent-impact")).toBe("quiz:talent-impact");
  });
});

describe("parseSavedProgress", () => {
  it("relit ce qui a été écrit", () => {
    const progress = saved({
      step: "question",
      index: 1,
      answers: { q1: "a1" },
      isStarted: true,
      startedAt: 1000,
      traffic: { utm: { source: "facebook" } },
    });
    expect(parseSavedProgress(serializeProgress(progress))).toEqual(progress);
  });

  it("renvoie null pour une valeur absente, corrompue ou d'un autre format", () => {
    expect(parseSavedProgress(null)).toBeNull();
    expect(parseSavedProgress("{pas du json")).toBeNull();
    expect(parseSavedProgress(JSON.stringify({ step: "question" }))).toBeNull();
    expect(parseSavedProgress(JSON.stringify({ ...saved(), sessionId: "x" }))).toBeNull();
    expect(parseSavedProgress(JSON.stringify({ ...saved(), step: "inconnu" }))).toBeNull();
  });
});

describe("reprise après rechargement", () => {
  it("écarte les réponses qui n'existent plus dans le contenu affiché", () => {
    expect(sanitizeAnswers({ q1: "a1", q2: "zz", qx: "a1" }, questions)).toEqual({ q1: "a1" });
  });

  it("reprend à la question enregistrée", () => {
    const restored = restoreProgress(saved({ step: "question", index: 2, answers: { q1: "a1", q2: "b2" } }), questions);
    expect(restored).toMatchObject({ step: "question", index: 2 });
  });

  it("ne dépasse jamais une question sans réponse", () => {
    const restored = restoreProgress(saved({ step: "question", index: 2, answers: { q1: "a1" } }), questions);
    expect(restored.index).toBe(1);
  });

  it("capture sans toutes les réponses : retour à la première question manquante", () => {
    const restored = restoreProgress(saved({ step: "capture", answers: { q1: "a1", q3: "a3" } }), questions);
    expect(restored).toMatchObject({ step: "question", index: 1 });
  });

  it("capture complète : reste sur la capture", () => {
    const answers = { q1: "a1", q2: "a2", q3: "a3" };
    expect(restoreProgress(saved({ step: "capture", answers }), questions).step).toBe("capture");
  });

  it("résultat sans contenu : retour à la capture ; index hors bornes ramené", () => {
    const answers = { q1: "a1", q2: "a2", q3: "a3" };
    expect(restoreProgress(saved({ step: "result", answers, result: null }), questions).step).toBe("capture");
    expect(restoreProgress(saved({ step: "question", index: 40, answers }), questions).index).toBe(2);
  });
});

describe("orderedAnswerIds", () => {
  it("renvoie les réponses dans l'ordre des questions", () => {
    expect(orderedAnswerIds({ q3: "b3", q1: "a1", q2: "a2" }, questions)).toEqual(["a1", "a2", "b3"]);
  });

  it("null s'il manque une réponse", () => {
    expect(orderedAnswerIds({ q1: "a1" }, questions)).toBeNull();
  });
});

describe("progressPercent", () => {
  it("la capture compte comme une étape de plus", () => {
    expect(progressPercent("intro", 0, 3)).toBe(0);
    expect(progressPercent("question", 0, 3)).toBe(0);
    expect(progressPercent("question", 2, 3)).toBe(50);
    expect(progressPercent("capture", 0, 3)).toBe(75);
    expect(progressPercent("result", 0, 3)).toBe(100);
  });
});

describe("délai minimal avant envoi", () => {
  it("reprend exactement la règle du serveur", () => {
    for (const count of [1, 2, 3, 4, 10, 30]) expect(minimumCompletionDelayMs(count)).toBe(serverDelay(count));
  });

  it("calcule l'attente restante, marge comprise", () => {
    const required = 3000 + COMPLETION_DELAY_MARGIN_MS;
    expect(remainingDelayMs(10_000, 10_000, 2)).toBe(required);
    expect(remainingDelayMs(10_000, 11_000, 2)).toBe(required - 1000);
    expect(remainingDelayMs(10_000, 60_000, 2)).toBe(0);
    expect(remainingDelayMs(null, 0, 5)).toBe(5000 + COMPLETION_DELAY_MARGIN_MS);
  });
});
