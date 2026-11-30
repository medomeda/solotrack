import { describe, expect, it } from "vitest";

import type { PublicQuizContent } from "@/lib/quiz-engine";
import {
  CAPTURE_MIN_DELAY_MS as SERVER_CAPTURE_DELAY,
  minimumCompletionDelayMs as serverDelay,
} from "@/server/services/public-quiz";

import {
  CAPTURE_MIN_DELAY_MS,
  COMPLETION_DELAY_MARGIN_MS,
  emptyProgress,
  hasCaptureStep,
  isValidSessionId,
  minimumCompletionDelayMs,
  newSessionId,
  orderedAnswerIds,
  parseSavedProgress,
  progressPercent,
  remainingCaptureDelayMs,
  remainingDelayMs,
  restoreProgress,
  type SavedProgress,
  sanitizeAnswers,
  serializeProgress,
  shouldOfferCapture,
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

const SUBMISSION = "7f1c2e9a-4b3d-4c5e-8f6a-1b2c3d4e5f60";
const lockedResult = { title: "Vous êtes Bâtisseuse", text: "Texte A", score: null, details: null };

describe("capture après le résultat (ADR 005)", () => {
  it("seul le mode « avant le résultat » a un écran de capture", () => {
    expect(hasCaptureStep("before_result")).toBe(true);
    expect(hasCaptureStep("after_result_required")).toBe(false);
    expect(hasCaptureStep("after_result_optional")).toBe(false);
  });

  it("garde submissionId et les drapeaux de capture, jamais de coordonnée", () => {
    const progress = saved({
      step: "result",
      result: lockedResult,
      submissionId: SUBMISSION,
      completedAt: 5000,
      isCaptureDismissed: true,
    });
    const raw = serializeProgress(progress);
    expect(parseSavedProgress(raw)).toEqual(progress);
    expect(Object.keys(JSON.parse(raw)).sort()).toEqual(
      [
        "answers",
        "completedAt",
        "index",
        "isCaptureDismissed",
        "isCaptured",
        "isStarted",
        "isVisitSent",
        "result",
        "sessionId",
        "startedAt",
        "step",
        "submissionId",
        "traffic",
      ].sort(),
    );
  });

  it("relit une progression enregistrée avant la refonte (champs absents → valeurs par défaut)", () => {
    const { submissionId, completedAt, isCaptured, isCaptureDismissed, ...legacy } = saved({ step: "question" });
    expect(parseSavedProgress(JSON.stringify(legacy))).toMatchObject({
      step: "question",
      submissionId: null,
      completedAt: null,
      isCaptured: false,
      isCaptureDismissed: false,
    });
    expect(parseSavedProgress(JSON.stringify({ ...saved(), submissionId: "pas-un-uuid" }))).toBeNull();
  });

  it("reprise après le résultat : pas d'écran de capture, retour à la dernière question si le résultat manque", () => {
    const answers = { q1: "a1", q2: "a2", q3: "a3" };
    const lost = restoreProgress(saved({ step: "result", answers, result: null }), questions, "after_result_optional");
    expect(lost).toMatchObject({ step: "question", index: 2 });
    const capture = restoreProgress(saved({ step: "capture", answers }), questions, "after_result_required");
    expect(capture).toMatchObject({ step: "question", index: 2 });
    const kept = restoreProgress(
      saved({ step: "result", answers, result: lockedResult, submissionId: SUBMISSION }),
      questions,
      "after_result_required",
    );
    expect(kept).toMatchObject({ step: "result", submissionId: SUBMISSION, result: lockedResult });
  });

  it("formulaire proposé tant que la participation n'est ni capturée ni refusée (« Non merci » en facultatif)", () => {
    const result = saved({ step: "result", result: lockedResult, submissionId: SUBMISSION });
    expect(shouldOfferCapture(result, "after_result_required")).toBe(true);
    expect(shouldOfferCapture(result, "after_result_optional")).toBe(true);
    expect(shouldOfferCapture(result, "before_result")).toBe(false);
    expect(shouldOfferCapture({ ...result, isCaptured: true }, "after_result_optional")).toBe(false);
    expect(shouldOfferCapture({ ...result, isCaptureDismissed: true }, "after_result_optional")).toBe(false);
    // « Non merci » n'existe pas en obligatoire : un drapeau égaré ne masque pas le formulaire
    expect(shouldOfferCapture({ ...result, isCaptureDismissed: true }, "after_result_required")).toBe(true);
    expect(shouldOfferCapture({ ...result, submissionId: null }, "after_result_required")).toBe(false);
    expect(shouldOfferCapture({ ...result, step: "question" }, "after_result_required")).toBe(false);
  });

  it("progression sans écran de capture : les questions seules font 100 %", () => {
    expect(progressPercent("question", 2, 4, false)).toBe(50);
    expect(progressPercent("question", 2, 4)).toBe(40);
  });

  it("délai minimal avant capture : règle du serveur, marge comprise, horloge qui recule bornée", () => {
    expect(CAPTURE_MIN_DELAY_MS).toBe(SERVER_CAPTURE_DELAY);
    const required = CAPTURE_MIN_DELAY_MS + COMPLETION_DELAY_MARGIN_MS;
    expect(remainingCaptureDelayMs(10_000, 10_000)).toBe(required);
    expect(remainingCaptureDelayMs(10_000, 11_500)).toBe(required - 1500);
    expect(remainingCaptureDelayMs(10_000, 20_000)).toBe(0);
    expect(remainingCaptureDelayMs(null, 0)).toBe(required);
    expect(remainingCaptureDelayMs(50_000, 10_000)).toBe(required);
  });
});

describe("revue QA : lien d'appel à l'action relu depuis l'onglet", () => {
  it("un lien qui n'est pas http(s) (javascript:, data:) rend la progression illisible", () => {
    const withCta = (ctaUrl: string) =>
      JSON.stringify({
        ...saved(),
        result: {
          title: "T",
          text: "x",
          details: { strengths: [], improvements: [], recommendations: [], ctaLabel: "Go", ctaUrl },
        },
      });
    expect(parseSavedProgress(withCta("https://example.com/rdv"))).not.toBeNull();
    expect(parseSavedProgress(withCta("javascript:alert(1)"))).toBeNull();
    expect(parseSavedProgress(withCta("data:text/html,x"))).toBeNull();
  });
});
