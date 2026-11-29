import { describe, expect, it } from "vitest";

import {
  buildAnswerSnapshot,
  buildResultView,
  computeResult,
  isHttpUrl,
  pickProfile,
  suggestQuizSlug,
  toPublicContent,
  validateForPublish,
  withSlugSuffix,
} from "@/lib/quiz-engine";
import { defaultQuizContent, parseStoredQuizContent, quizContentSchema } from "@/server/schemas/quiz-content";
import { publishableContent } from "@/test/quiz-fixtures";

import { randomUUID } from "node:crypto";

const TAGS = [randomUUID(), randomUUID()];

describe("pickProfile", () => {
  const profiles = [
    { id: "a", priority: 0 },
    { id: "b", priority: 5 },
    { id: "c", priority: 5 },
  ];

  it("profil majoritaire", () => {
    expect(
      pickProfile(
        profiles,
        new Map([
          ["a", 3],
          ["b", 1],
        ]),
      ),
    ).toBe("a");
  });

  it("égalité : priorité la plus haute, puis premier défini", () => {
    expect(
      pickProfile(
        profiles,
        new Map([
          ["a", 2],
          ["b", 2],
          ["c", 2],
        ]),
      ),
    ).toBe("b");
    // Aucun choix : tous à 0 -> priorité puis ordre
    expect(pickProfile(profiles, new Map())).toBe("b");
    expect(
      pickProfile(
        [
          { id: "x", priority: 1 },
          { id: "y", priority: 1 },
        ],
        new Map(),
      ),
    ).toBe("x");
  });

  it("aucun profil : null", () => {
    expect(pickProfile([], new Map())).toBeNull();
  });
});

describe("computeResult", () => {
  const { content, profileA, profileB, answers } = publishableContent(TAGS);

  it("calcule le profil à partir des seuls identifiants", () => {
    const result = computeResult(content, [answers[0]?.a as string, answers[1]?.a as string]);
    expect(result).toMatchObject({ ok: true, profileId: profileA });
  });

  it("égalité 1-1 : la priorité (B = 5) l'emporte ; déterministe quel que soit l'ordre d'envoi", () => {
    const ids = [answers[0]?.a as string, answers[1]?.b as string];
    expect(computeResult(content, ids)).toMatchObject({ ok: true, profileId: profileB });
    expect(computeResult(content, [...ids].reverse())).toMatchObject({ ok: true, profileId: profileB });
  });

  it("égalité à priorité égale : le premier profil défini l'emporte", () => {
    const equal = {
      ...content,
      profiles: content.profiles.map((profile) => ({ ...profile, priority: 3 })),
    };
    expect(computeResult(equal, [answers[0]?.b as string, answers[1]?.a as string])).toMatchObject({
      ok: true,
      profileId: profileA,
    });
  });

  it("réponses dans l'ordre des questions", () => {
    const result = computeResult(content, [answers[1]?.a as string, answers[0]?.b as string]);
    if (!result.ok) throw new Error("échec inattendu");
    expect(result.answers.map((a) => a.answerId)).toEqual([answers[0]?.b, answers[1]?.a]);
  });

  it("réponse manquante : MISSING", () => {
    expect(computeResult(content, [answers[0]?.a as string])).toEqual({ ok: false, error: "MISSING" });
    expect(computeResult(content, [])).toEqual({ ok: false, error: "MISSING" });
  });

  it("identifiant forgé (inconnu ou identifiant de profil) : UNKNOWN, sans effet", () => {
    expect(computeResult(content, [answers[0]?.a as string, randomUUID()])).toEqual({ ok: false, error: "UNKNOWN" });
    expect(computeResult(content, [answers[0]?.a as string, profileB])).toEqual({ ok: false, error: "UNKNOWN" });
  });

  it("doublon ou deux réponses à la même question : DUPLICATE", () => {
    const a = answers[0]?.a as string;
    expect(computeResult(content, [a, a, answers[1]?.a as string])).toEqual({ ok: false, error: "DUPLICATE" });
    expect(computeResult(content, [a, answers[0]?.b as string, answers[1]?.a as string])).toEqual({
      ok: false,
      error: "DUPLICATE",
    });
  });

  it("instantané des réponses telles qu'affichées", () => {
    const result = computeResult(content, [answers[0]?.a as string, answers[1]?.b as string]);
    if (!result.ok) throw new Error("échec inattendu");
    expect(buildAnswerSnapshot(content, result.answers)).toEqual([
      { question: "Question 1", answer: "Réponse A1" },
      { question: "Question 2", answer: "Réponse B2" },
    ]);
  });
});

describe("vues publiques", () => {
  const { content } = publishableContent(TAGS);

  it("toPublicContent retire profils, profileId et tagId", () => {
    const view = toPublicContent(content);
    const json = JSON.stringify(view);
    expect(json).not.toContain("profileId");
    expect(json).not.toContain("tagId");
    expect(json).not.toContain("Bâtisseuse");
    expect(view).not.toHaveProperty("profiles");
    expect(view.questions[0]?.answers[0]).toEqual({ id: expect.any(String), text: "Réponse A1" });
  });

  it("buildResultView : titre, texte et appel à l'action ; lien invalide ou vide : pas de bouton", () => {
    const [a, b] = content.profiles;
    if (!a || !b) throw new Error("fixture");
    expect(buildResultView(a)).toEqual({
      title: "Vous êtes Bâtisseuse",
      text: "Texte A",
      ctaLabel: "Prendre rendez-vous",
      ctaUrl: "https://example.com/rdv",
    });
    expect(buildResultView(b)).toMatchObject({ ctaLabel: null, ctaUrl: null });
    expect(buildResultView({ ...a, ctaUrl: "javascript:alert(1)" })).toMatchObject({ ctaUrl: null });
  });
});

describe("validateForPublish", () => {
  const tagIds = new Set(TAGS);

  it("contenu complet : aucun problème", () => {
    const { content } = publishableContent(TAGS);
    expect(validateForPublish({ title: "Talent Impact", slug: "talent-impact", content, tagIds })).toEqual([]);
  });

  it("contenu par défaut et titre vide : problèmes rattachés à leur étape", () => {
    const issues = validateForPublish({ title: "  ", content: defaultQuizContent(), tagIds });
    expect(issues.map((issue) => [issue.step, issue.code])).toEqual([
      ["informations", "TITLE_EMPTY"],
      ["questions", "NO_QUESTION"],
      ["resultats", "NO_PROFILE"],
    ]);
  });

  it("chaque contrôle bloquant est détecté", () => {
    const { content, profileA } = publishableContent(TAGS);
    const [q1, q2] = content.questions;
    const [pA, pB] = content.profiles;
    if (!q1 || !q2 || !pA || !pB) throw new Error("fixture");
    const broken = {
      ...content,
      questions: [
        { ...q1, text: "", answers: [{ ...(q1.answers[0] as (typeof q1.answers)[number]), text: " " }] },
        { ...q2, answers: q2.answers.map((answer) => ({ ...answer, profileId: profileA })) },
      ],
      profiles: [
        { ...pA, name: "", resultText: "", tagId: randomUUID(), ctaUrl: "ftp://x", ctaLabel: "" },
        { ...pB, tagId: null },
      ],
      capture: { ...content.capture, consentLabel: "", heardFrom: { enabled: true, options: [], allowOther: true } },
    };
    const codes = validateForPublish({ title: "T", slug: "Mauvais_Slug", content: broken, tagIds }).map(
      (issue) => issue.code,
    );
    expect(codes).toEqual(
      expect.arrayContaining([
        "SLUG_INVALID",
        "QUESTION_TEXT_EMPTY",
        "TOO_FEW_ANSWERS",
        "ANSWER_EMPTY",
        "PROFILE_NAME_EMPTY",
        "PROFILE_RESULT_EMPTY",
        "PROFILE_UNREACHABLE",
        "PROFILE_TAG_MISSING",
        "CTA_URL_INVALID",
        "CTA_LABEL_EMPTY",
        "CONSENT_LABEL_EMPTY",
        "HEARD_FROM_NO_OPTION",
      ]),
    );
  });

  it("réponse sans profil ou rattachée à un profil supprimé : ANSWER_WITHOUT_PROFILE", () => {
    const { content } = publishableContent(TAGS);
    const q1 = content.questions[0];
    if (!q1) throw new Error("fixture");
    const broken = {
      ...content,
      questions: [
        {
          ...q1,
          answers: [
            { ...(q1.answers[0] as (typeof q1.answers)[number]), profileId: null },
            { ...(q1.answers[1] as (typeof q1.answers)[number]), profileId: randomUUID() },
          ],
        },
        ...content.questions.slice(1),
      ],
    };
    const issues = validateForPublish({ title: "T", content: broken, tagIds });
    expect(issues.filter((issue) => issue.code === "ANSWER_WITHOUT_PROFILE")).toHaveLength(2);
    expect(issues.every((issue) => issue.step === "questions")).toBe(true);
  });
});

describe("adresse publique et liens", () => {
  it("suggestQuizSlug : sans accents, tirets simples, bornes", () => {
    expect(suggestQuizSlug("Talent Impact : quel est votre talent ?")).toBe("talent-impact-quel-est-votre-talent");
    expect(suggestQuizSlug("Évolution & Réussite")).toBe("evolution-reussite");
    expect(suggestQuizSlug("")).toBe("quiz");
    expect(suggestQuizSlug("ab")).toBe("quiz");
    expect(suggestQuizSlug("x".repeat(200))).toHaveLength(80);
  });

  it("withSlugSuffix reste dans la longueur maximale", () => {
    expect(withSlugSuffix("talent", 1)).toBe("talent");
    expect(withSlugSuffix("talent", 2)).toBe("talent-2");
    expect(withSlugSuffix("x".repeat(80), 12)).toHaveLength(80);
  });

  it("isHttpUrl", () => {
    expect(isHttpUrl("https://exemple.fr")).toBe(true);
    expect(isHttpUrl("http://exemple.fr/a?b=1")).toBe(true);
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpUrl("exemple.fr")).toBe(false);
  });
});

describe("quizContentSchema", () => {
  it("accepte le contenu par défaut et refuse une clé inconnue ou un identifiant invalide", () => {
    expect(quizContentSchema.safeParse(defaultQuizContent()).success).toBe(true);
    expect(quizContentSchema.safeParse({ ...defaultQuizContent(), score: 3 }).success).toBe(false);
    const { content } = publishableContent(TAGS);
    const q1 = content.questions[0];
    if (!q1) throw new Error("fixture");
    expect(quizContentSchema.safeParse({ ...content, questions: [{ ...q1, id: "1" }] }).success).toBe(false);
  });

  it("lecture défensive d'un contenu stocké invalide : null", () => {
    expect(parseStoredQuizContent({ schemaVersion: 2 })).toBeNull();
    expect(parseStoredQuizContent(null)).toBeNull();
  });

  it("priorité absente : 0 par défaut", () => {
    const { content } = publishableContent(TAGS);
    const { priority: _p, ...profile } = content.profiles[0] as (typeof content.profiles)[number];
    const parsed = quizContentSchema.parse({ ...content, profiles: [profile] });
    expect(parsed.profiles[0]?.priority).toBe(0);
  });
});
