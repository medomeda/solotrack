import { describe, expect, it } from "vitest";

import {
  buildAnswerSnapshot,
  buildResultView,
  buildScoreSnapshot,
  computeResult,
  isHttpUrl,
  pickProfile,
  profilePotential,
  QUIZ_BUILDER_STEPS,
  suggestQuizSlug,
  toPublicContent,
  validateCaptureInput,
  validateForPublish,
  withSlugSuffix,
} from "@/lib/quiz-engine";
import {
  defaultQuizContent,
  parseStoredQuizContent,
  type QuizContent,
  quizContentSchema,
  upgradeQuizContentV1,
} from "@/server/schemas/quiz-content";
import { type QuizContentV1, quizContentSchemaV1 } from "@/server/schemas/quiz-content-v1";
import { publishableContent, withCapture } from "@/test/quiz-fixtures";

import { randomUUID } from "node:crypto";

const TAGS = [randomUUID(), randomUUID()];

/* Contenu v1 « réel » (forme enregistrée le 28/11/2026) : 3 questions, 3 profils, une réponse sans profil. */
const V1_IDS = {
  p: [randomUUID(), randomUUID(), randomUUID()],
  q: [randomUUID(), randomUUID(), randomUUID()],
  a: [0, 1, 2].map(() => [randomUUID(), randomUUID(), randomUUID()]),
};
const V1_CONTENT: QuizContentV1 = {
  schemaVersion: 1,
  introduction: "Quel talent vous anime ?",
  questions: V1_IDS.q.map((id, qi) => ({
    id,
    text: `Question ${qi + 1}`,
    answers: (V1_IDS.a[qi] as string[]).map((answerId, ai) => ({
      id: answerId,
      text: `Réponse ${qi + 1}.${ai + 1}`,
      // Q3, 3e réponse : sans profil (brouillon v1 incomplet)
      profileId: qi === 2 && ai === 2 ? null : (V1_IDS.p[ai] as string),
    })),
  })),
  profiles: V1_IDS.p.map((id, pi) => ({
    id,
    name: ["Bâtisseuse", "Visionnaire", "Passeuse"][pi] as string,
    priority: [0, 5, 5][pi] as number,
    resultTitle: `Titre ${pi + 1}`,
    resultText: `Texte ${pi + 1}`,
    tagId: TAGS[0] as string,
    ctaLabel: "",
    ctaUrl: "",
  })),
  capture: {
    text: "Laissez votre e-mail",
    consentLabel: "J'accepte",
    heardFrom: { enabled: true, options: ["Instagram"], allowOther: false },
  },
};

/** Profil v1 (comptage majoritaire, priorité, ordre) recalculé hors du moteur v2 : référence de non-régression. */
function v1ReferenceProfile(content: QuizContentV1, answerIds: string[]): string | null {
  const counts = new Map<string, number>();
  for (const question of content.questions) {
    for (const answer of question.answers) {
      if (answerIds.includes(answer.id) && answer.profileId) {
        counts.set(answer.profileId, (counts.get(answer.profileId) ?? 0) + 1);
      }
    }
  }
  let best: { id: string; count: number; priority: number } | null = null;
  for (const profile of content.profiles) {
    const count = counts.get(profile.id) ?? 0;
    if (!best || count > best.count || (count === best.count && profile.priority > best.priority)) {
      best = { id: profile.id, count, priority: profile.priority };
    }
  }
  return best?.id ?? null;
}

describe("pickProfile", () => {
  const profiles = [
    { id: "a", priority: 0 },
    { id: "b", priority: 5 },
    { id: "c", priority: 5 },
  ];

  it("plus haut total de points", () => {
    expect(pickProfile(profiles, { a: 3, b: 1 })).toBe("a");
    expect(pickProfile(profiles, { a: 3, b: 1, c: 7 })).toBe("c");
  });

  it("égalité : priorité la plus haute, puis premier défini", () => {
    expect(pickProfile(profiles, { a: 2, b: 2, c: 2 })).toBe("b");
    // Aucun point : tous à 0 -> priorité puis ordre
    expect(pickProfile(profiles, {})).toBe("b");
    expect(
      pickProfile(
        [
          { id: "x", priority: 1 },
          { id: "y", priority: 1 },
        ],
        {},
      ),
    ).toBe("x");
  });

  it("aucun profil : null", () => {
    expect(pickProfile([], {})).toBeNull();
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

describe("points multiples par réponse", () => {
  const { content, profileA, profileB, answers } = publishableContent(TAGS);
  const profileC = randomUUID();
  const [q1, q2] = content.questions;
  const [pA, pB] = content.profiles;
  if (!q1 || !q2 || !pA || !pB) throw new Error("fixture");
  // Q1.a : 3 pts A + 2 pts C ; Q1.b : 5 pts B ; Q2.a : 1 pt A + 4 pts C ; Q2.b : 2 pts B + 2 pts C
  const multi: QuizContent = {
    ...content,
    profiles: [pA, pB, { ...pB, id: profileC, name: "Passeuse", priority: 0 }],
    questions: [
      {
        ...q1,
        answers: [
          {
            ...(q1.answers[0] as QuizContent["questions"][number]["answers"][number]),
            profilePoints: [
              { profileId: profileA, points: 3 },
              { profileId: profileC, points: 2 },
            ],
          },
          {
            ...(q1.answers[1] as QuizContent["questions"][number]["answers"][number]),
            profilePoints: [{ profileId: profileB, points: 5 }],
          },
        ],
      },
      {
        ...q2,
        answers: [
          {
            ...(q2.answers[0] as QuizContent["questions"][number]["answers"][number]),
            profilePoints: [
              { profileId: profileA, points: 1 },
              { profileId: profileC, points: 4 },
              // Entrée vers un profil supprimé : ignorée par le calcul
              { profileId: randomUUID(), points: 10 },
            ],
          },
          {
            ...(q2.answers[1] as QuizContent["questions"][number]["answers"][number]),
            profilePoints: [
              { profileId: profileB, points: 2 },
              { profileId: profileC, points: 2 },
            ],
          },
        ],
      },
    ],
  };
  const a1 = answers[0]?.a as string;
  const b1 = answers[0]?.b as string;
  const a2 = answers[1]?.a as string;
  const b2 = answers[1]?.b as string;

  it("somme des points par profil ; plus haut total gagnant", () => {
    expect(computeResult(multi, [a1, a2])).toEqual({
      ok: true,
      totalScore: null,
      maxScore: null,
      profileId: profileC,
      answers: [
        { questionId: q1.id, answerId: a1 },
        { questionId: q2.id, answerId: a2 },
      ],
      scores: { [profileA]: 4, [profileB]: 0, [profileC]: 6 },
    });
    expect(computeResult(multi, [b1, b2])).toMatchObject({
      profileId: profileB,
      scores: { [profileA]: 0, [profileB]: 7, [profileC]: 2 },
    });
  });

  it("égalité de points : priorité la plus haute (B = 5) ; à priorité égale, premier défini", () => {
    // a1 + b2 : A 3, B 2, C 4 -> C ; b1 + a2 : A 1, B 5, C 4 -> B
    expect(computeResult(multi, [a1, b2])).toMatchObject({ profileId: profileC });
    const tie: QuizContent = {
      ...multi,
      questions: multi.questions.map((question) => ({
        ...question,
        answers: question.answers.map((answer) => ({
          ...answer,
          profilePoints: multi.profiles.map((profile) => ({ profileId: profile.id, points: 2 })),
        })),
      })),
    };
    // Tous à 4 points : B (priorité 5) l'emporte sur A et C (priorité 0)
    expect(computeResult(tie, [a1, a2])).toMatchObject({ profileId: profileB });
    const samePriority = { ...tie, profiles: tie.profiles.map((profile) => ({ ...profile, priority: 1 })) };
    expect(computeResult(samePriority, [a1, a2])).toMatchObject({ profileId: profileA });
  });

  it("buildScoreSnapshot : noms copiés, points décroissants puis ordre de définition", () => {
    expect(buildScoreSnapshot(multi, { [profileA]: 4, [profileB]: 4, [profileC]: 6 })).toEqual([
      { profileId: profileC, profileName: "Passeuse", points: 6 },
      { profileId: profileA, profileName: "Bâtisseuse", points: 4 },
      { profileId: profileB, profileName: "Visionnaire", points: 4 },
    ]);
  });

  it("profilePotential : maximum par question, part relative et mention « peu probable » sous 50 %", () => {
    // A : max(3, 0) + max(1, 0) = 4 ; B : 5 + 2 = 7 ; C : 2 + 4 = 6
    expect(profilePotential(multi)).toEqual([
      { profileId: profileA, potential: 4, share: 4 / 7, isUnlikely: false },
      { profileId: profileB, potential: 7, share: 1, isUnlikely: false },
      { profileId: profileC, potential: 6, share: 6 / 7, isUnlikely: false },
    ]);
    const unbalanced = {
      ...multi,
      questions: multi.questions.map((question) => ({
        ...question,
        answers: question.answers.map((answer) => ({
          ...answer,
          profilePoints: answer.profilePoints.map((entry) =>
            entry.profileId === profileB ? { ...entry, points: 10 } : entry,
          ),
        })),
      })),
    };
    // B : 20 ; A : 4 (20 %) et C : 6 (30 %) -> peu probables
    expect(profilePotential(unbalanced).map((entry) => entry.isUnlikely)).toEqual([true, false, true]);
    expect(profilePotential(defaultQuizContent())).toEqual([]);
  });
});

describe("conversion v1 -> v2 (lecture)", () => {
  it("le schéma v1 figé valide un contenu v1 réel ; la lecture le rend en v2", () => {
    expect(quizContentSchemaV1.safeParse(V1_CONTENT).success).toBe(true);
    const upgraded = parseStoredQuizContent(V1_CONTENT);
    expect(upgraded).not.toBeNull();
    expect(upgraded).toMatchObject({
      schemaVersion: 2,
      introduction: V1_CONTENT.introduction,
      capture: {
        mode: "before_result",
        text: "Laissez votre e-mail",
        consentLabel: "J'accepte",
        fields: { firstName: "optional", lastName: "hidden", phone: "hidden" },
        extraFields: [],
        heardFrom: { enabled: true, options: ["Instagram"], allowOther: false },
      },
    });
    expect(upgraded?.profiles[0]).toEqual({
      id: V1_IDS.p[0],
      name: "Bâtisseuse",
      priority: 0,
      tagId: TAGS[0],
      scoreRange: null,
      resultTitle: "Titre 1",
      resultText: "Texte 1",
      strengths: [],
      improvements: [],
      recommendations: [],
      ctaLabel: "",
      ctaUrl: "",
    });
    // profileId -> 1 point ; null -> aucun point
    expect(upgraded?.questions[0]?.answers[1]?.profilePoints).toEqual([{ profileId: V1_IDS.p[1], points: 1 }]);
    expect(upgraded?.questions[2]?.answers[2]?.profilePoints).toEqual([]);
  });

  it("conversion idempotente et forme identique à un contenu v2 enregistré (comparaison structurelle)", () => {
    const upgraded = upgradeQuizContentV1(V1_CONTENT);
    const reread = parseStoredQuizContent(upgraded);
    expect(reread).toEqual(upgraded);
    expect(JSON.stringify(parseStoredQuizContent(V1_CONTENT))).toBe(JSON.stringify(reread));
  });

  it("non-régression : pour TOUTES les combinaisons de réponses, même profil qu'en v1", () => {
    const upgraded = parseStoredQuizContent(V1_CONTENT);
    if (!upgraded) throw new Error("conversion");
    const [q1, q2, q3] = V1_IDS.a as [string[], string[], string[]];
    let checked = 0;
    for (const x of q1) {
      for (const y of q2) {
        for (const z of q3) {
          const ids = [x, y, z];
          const result = computeResult(upgraded, ids);
          expect(result.ok && result.profileId).toBe(v1ReferenceProfile(V1_CONTENT, ids));
          checked++;
        }
      }
    }
    expect(checked).toBe(27);
  });

  it("v1 invalide (clé inconnue) : null, jamais exécuté", () => {
    expect(parseStoredQuizContent({ ...V1_CONTENT, score: 1 })).toBeNull();
    // Forme mélangée : v1 annoncée avec des points v2
    const q = V1_CONTENT.questions[0];
    if (!q) throw new Error("fixture");
    const mixed = {
      ...V1_CONTENT,
      questions: [{ ...q, answers: q.answers.map(({ profileId: _p, ...a }) => ({ ...a, profilePoints: [] })) }],
    };
    expect(parseStoredQuizContent(mixed)).toBeNull();
  });
});

describe("vues publiques", () => {
  const { content } = publishableContent(TAGS);

  it("toPublicContent retire profils, points et tagId ; garde la configuration de la capture", () => {
    const field = {
      id: randomUUID(),
      label: "Ville",
      required: true,
      type: "choice" as const,
      options: ["Dakar", "Lyon"],
    };
    const view = toPublicContent(
      withCapture(content, {
        mode: "after_result_required",
        fields: { firstName: "required", lastName: "optional", phone: "hidden" },
        extraFields: [field],
      }),
    );
    const json = JSON.stringify(view);
    for (const forbidden of ["profileId", "profilePoints", "points", "tagId", "Bâtisseuse", "Rigueur", "Texte A"]) {
      expect(json).not.toContain(forbidden);
    }
    expect(view).not.toHaveProperty("profiles");
    expect(view.questions[0]?.answers[0]).toEqual({ id: expect.any(String), text: "Réponse A1" });
    expect(view.capture).toEqual({
      mode: "after_result_required",
      text: content.capture.text,
      consentLabel: content.capture.consentLabel,
      fields: { firstName: "required", lastName: "optional", phone: "hidden" },
      extraFields: [field],
      heardFrom: content.capture.heardFrom,
    });
  });

  it("buildResultView : titre, texte et détails ; lien invalide ou vide : pas de bouton ; éléments vides filtrés", () => {
    const [a, b] = content.profiles;
    if (!a || !b) throw new Error("fixture");
    expect(buildResultView(a, { isLocked: false })).toEqual({
      title: "Vous êtes Bâtisseuse",
      text: "Texte A",
      score: null,
      details: {
        strengths: ["Rigueur"],
        improvements: [],
        recommendations: ["Planifiez"],
        ctaLabel: "Prendre rendez-vous",
        ctaUrl: "https://example.com/rdv",
      },
    });
    expect(buildResultView(b, { isLocked: false }).details).toMatchObject({ ctaLabel: null, ctaUrl: null });
    expect(buildResultView({ ...a, ctaUrl: "javascript:alert(1)" }, { isLocked: false }).details).toMatchObject({
      ctaUrl: null,
    });
    expect(buildResultView({ ...a, strengths: ["", " Rigueur "] }, { isLocked: false }).details?.strengths).toEqual([
      "Rigueur",
    ]);
  });

  it("buildResultView verrouillé : titre et texte seulement (rien à contourner côté navigateur)", () => {
    const [a] = content.profiles;
    if (!a) throw new Error("fixture");
    const locked = buildResultView(a, { isLocked: true });
    expect(locked).toEqual({ title: "Vous êtes Bâtisseuse", text: "Texte A", score: null, details: null });
    expect(JSON.stringify(locked)).not.toContain("example.com");
  });
});

describe("validateForPublish", () => {
  const tagIds = new Set(TAGS);

  it("6 étapes du constructeur", () => {
    expect(QUIZ_BUILDER_STEPS).toEqual(["informations", "profils", "questions", "resultats", "capture", "publication"]);
  });

  it("contenu complet : aucun problème", () => {
    const { content } = publishableContent(TAGS);
    expect(validateForPublish({ title: "Talent Impact", slug: "talent-impact", content, tagIds })).toEqual([]);
  });

  it("contenu par défaut et titre vide : problèmes rattachés à leur étape", () => {
    const issues = validateForPublish({ title: "  ", content: defaultQuizContent(), tagIds });
    expect(issues.map((issue) => [issue.step, issue.code])).toEqual([
      ["informations", "TITLE_EMPTY"],
      ["profils", "NO_PROFILE"],
      ["questions", "NO_QUESTION"],
    ]);
  });

  it("chaque contrôle bloquant est détecté, à la bonne étape", () => {
    const { content, profileA } = publishableContent(TAGS);
    const [q1, q2] = content.questions;
    const [pA, pB] = content.profiles;
    if (!q1 || !q2 || !pA || !pB) throw new Error("fixture");
    const broken: QuizContent = {
      ...content,
      questions: [
        { ...q1, text: "", answers: [{ ...(q1.answers[0] as (typeof q1.answers)[number]), text: " " }] },
        {
          ...q2,
          answers: q2.answers.map((answer) => ({ ...answer, profilePoints: [{ profileId: profileA, points: 2 }] })),
        },
      ],
      profiles: [
        { ...pA, name: "", resultText: "", tagId: randomUUID(), ctaUrl: "ftp://x", ctaLabel: "", strengths: [" "] },
        { ...pB, tagId: null },
      ],
      capture: {
        ...content.capture,
        consentLabel: "",
        heardFrom: { enabled: true, options: [], allowOther: true },
        extraFields: [
          { id: randomUUID(), label: "", required: false, type: "text" },
          { id: randomUUID(), label: "Ville", required: true, type: "choice", options: ["Dakar"] },
          { id: randomUUID(), label: "Statut", required: false, type: "choice", options: ["A", "A", ""] },
        ],
      },
    };
    const issues = validateForPublish({ title: "T", slug: "Mauvais_Slug", content: broken, tagIds });
    const pairs = issues.map((issue) => `${issue.step}:${issue.code}`);
    expect(pairs).toEqual(
      expect.arrayContaining([
        "informations:SLUG_INVALID",
        "profils:PROFILE_NAME_EMPTY",
        "questions:QUESTION_TEXT_EMPTY",
        "questions:TOO_FEW_ANSWERS",
        "questions:ANSWER_EMPTY",
        "questions:PROFILE_UNREACHABLE",
        "resultats:PROFILE_RESULT_EMPTY",
        "resultats:PROFILE_TAG_MISSING",
        "resultats:CTA_URL_INVALID",
        "resultats:CTA_LABEL_EMPTY",
        "resultats:RESULT_ITEM_EMPTY",
        "capture:CONSENT_LABEL_EMPTY",
        "capture:HEARD_FROM_NO_OPTION",
        "capture:EXTRA_FIELD_LABEL_EMPTY",
        "capture:EXTRA_FIELD_TOO_FEW_OPTIONS",
        "capture:EXTRA_FIELD_OPTION_INVALID",
      ]),
    );
    // B n'a plus aucun point : inobtenable, signalé à l'étape Questions avec son identifiant
    expect(issues.find((issue) => issue.code === "PROFILE_UNREACHABLE")).toMatchObject({ profileId: pB.id });
    expect(issues.filter((issue) => issue.code === "EXTRA_FIELD_OPTION_INVALID")).toHaveLength(1);
  });

  it("réponse sans point (vide ou tout à 0) : ANSWER_WITHOUT_POINTS ; profil supprimé : ANSWER_UNKNOWN_PROFILE", () => {
    const { content, profileA, profileB } = publishableContent(TAGS);
    const q1 = content.questions[0];
    if (!q1) throw new Error("fixture");
    const [a0, a1] = q1.answers as [(typeof q1.answers)[number], (typeof q1.answers)[number]];
    const ghost = randomUUID();
    const broken: QuizContent = {
      ...content,
      questions: [
        {
          ...q1,
          answers: [
            { ...a0, profilePoints: [] },
            { ...a1, profilePoints: [{ profileId: profileA, points: 0 }] },
          ],
        },
        ...content.questions.slice(1),
      ],
    };
    const issues = validateForPublish({ title: "T", content: broken, tagIds });
    expect(issues.filter((issue) => issue.code === "ANSWER_WITHOUT_POINTS")).toHaveLength(2);
    expect(issues.every((issue) => issue.step === "questions")).toBe(true);

    const unknown: QuizContent = {
      ...content,
      questions: [
        {
          ...q1,
          answers: [
            { ...a0, profilePoints: [{ profileId: ghost, points: 3 }] },
            {
              ...a1,
              profilePoints: [
                { profileId: profileB, points: 1 },
                { profileId: ghost, points: 1 },
              ],
            },
          ],
        },
        ...content.questions.slice(1),
      ],
    };
    const codes = validateForPublish({ title: "T", content: unknown, tagIds }).map((issue) => issue.code);
    // a0 : profil supprimé ET aucun point vers un profil existant ; a1 : profil supprimé seulement
    expect(codes.filter((code) => code === "ANSWER_UNKNOWN_PROFILE")).toHaveLength(2);
    expect(codes.filter((code) => code === "ANSWER_WITHOUT_POINTS")).toHaveLength(1);
  });

  it("capture obligatoire après le résultat : chaque profil doit avoir quelque chose à débloquer", () => {
    const { content } = publishableContent(TAGS);
    const locked = withCapture(content, { mode: "after_result_required" });
    expect(validateForPublish({ title: "T", content: locked, tagIds })).toEqual([]);
    const [pA, pB] = locked.profiles;
    if (!pA || !pB) throw new Error("fixture");
    const empty = (profile: typeof pA) => ({ ...profile, strengths: [], improvements: [], recommendations: [] });
    const nothing = { ...locked, profiles: [empty(pA), { ...empty(pB), ctaUrl: "", ctaLabel: "" }] };
    const issues = validateForPublish({ title: "T", content: nothing, tagIds });
    // A garde son appel à l'action ; B n'a plus rien
    expect(issues.map((issue) => [issue.step, issue.code, issue.profileId])).toEqual([
      ["resultats", "CAPTURE_NOTHING_LOCKED", pB.id],
    ]);
    // Facultatif : rien n'est verrouillé, aucun contrôle
    expect(
      validateForPublish({ title: "T", content: withCapture(nothing, { mode: "after_result_optional" }), tagIds }),
    ).toEqual([]);
  });
});

describe("validateCaptureInput", () => {
  const { content } = publishableContent(TAGS);
  const cityId = randomUUID();
  const noteId = randomUUID();
  const capture = withCapture(content, {
    fields: { firstName: "required", lastName: "optional", phone: "optional" },
    extraFields: [
      { id: cityId, label: "Ville", required: true, type: "choice", options: ["Dakar", "Lyon"] },
      { id: noteId, label: "Votre défi", required: false, type: "text" },
    ],
    heardFrom: { enabled: true, options: ["Instagram"], allowOther: false },
  }).capture;
  const valid = {
    email: " Awa@Exemple.FR ",
    firstName: " Awa ",
    consent: true,
    extraFields: [{ fieldId: cityId, value: "Dakar" }],
  };

  it("coordonnées conformes : valeurs normalisées, champs complémentaires avec libellé, ordre de définition", () => {
    expect(
      validateCaptureInput(capture, {
        ...valid,
        phone: "+221 77 000 00 00",
        heardFrom: "Instagram",
        extraFields: [
          { fieldId: noteId, value: " Trouver des clientes " },
          { fieldId: cityId, value: "Dakar" },
        ],
      }),
    ).toEqual({
      ok: true,
      data: {
        email: "awa@exemple.fr",
        firstName: "Awa",
        lastName: null,
        phone: "+221 77 000 00 00",
        consent: true,
        heardFrom: "Instagram",
        extraFields: [
          { id: cityId, label: "Ville", value: "Dakar" },
          { id: noteId, label: "Votre défi", value: "Trouver des clientes" },
        ],
      },
    });
  });

  it("e-mail manquant ou invalide, champ obligatoire vide : refus", () => {
    const result = validateCaptureInput(capture, { ...valid, email: "", firstName: "  ", extraFields: [] });
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.issues.map((issue) => [issue.field, issue.code])).toEqual([
      ["email", "REQUIRED"],
      ["firstName", "REQUIRED"],
      ["extraField", "REQUIRED"],
    ]);
    expect(validateCaptureInput(capture, { ...valid, email: "pas-un-email" }).ok).toBe(false);
  });

  it("champ masqué renseigné : refus (NOT_ALLOWED) ; masqué vide : ignoré", () => {
    const hidden = {
      ...capture,
      fields: { firstName: "hidden" as const, lastName: "hidden" as const, phone: "hidden" as const },
    };
    const result = validateCaptureInput(hidden, { ...valid, phone: "0600000000" });
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.issues.map((issue) => [issue.field, issue.code])).toEqual([
        ["firstName", "NOT_ALLOWED"],
        ["phone", "NOT_ALLOWED"],
      ]);
    }
    expect(validateCaptureInput(hidden, { ...valid, firstName: "", lastName: "" })).toMatchObject({
      ok: true,
      data: { firstName: null, lastName: null, phone: null },
    });
  });

  it("téléphone : au moins 6 chiffres", () => {
    expect(validateCaptureInput(capture, { ...valid, phone: "12 34" }).ok).toBe(false);
    expect(validateCaptureInput(capture, { ...valid, phone: "06 12 34 56 78" }).ok).toBe(true);
  });

  it("champs complémentaires : inconnu, en double, choix hors liste, texte trop long refusés", () => {
    const refused = (extraFields: { fieldId: string; value: string }[]) =>
      validateCaptureInput(capture, { ...valid, extraFields });
    expect(refused([...valid.extraFields, { fieldId: randomUUID(), value: "x" }]).ok).toBe(false);
    expect(refused([...valid.extraFields, { fieldId: cityId, value: "Lyon" }]).ok).toBe(false);
    expect(refused([{ fieldId: cityId, value: "Paris" }]).ok).toBe(false);
    expect(refused([...valid.extraFields, { fieldId: noteId, value: "x".repeat(301) }]).ok).toBe(false);
    // Facultatif vide : non enregistré
    expect(refused([...valid.extraFields, { fieldId: noteId, value: "  " }])).toMatchObject({
      ok: true,
      data: { extraFields: [{ id: cityId }] },
    });
  });

  it("« connu par » : hors choix refusé sans « Autre » ; désactivé, valeur ignorée", () => {
    expect(validateCaptureInput(capture, { ...valid, heardFrom: "Ailleurs" }).ok).toBe(false);
    const disabled = { ...capture, heardFrom: { ...capture.heardFrom, enabled: false } };
    expect(validateCaptureInput(disabled, { ...valid, heardFrom: "Ailleurs" })).toMatchObject({
      ok: true,
      data: { heardFrom: null },
    });
    const other = { ...capture, heardFrom: { ...capture.heardFrom, allowOther: true } };
    expect(validateCaptureInput(other, { ...valid, heardFrom: "Ailleurs" })).toMatchObject({
      ok: true,
      data: { heardFrom: "Ailleurs" },
    });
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
    expect(parseStoredQuizContent({ schemaVersion: 3 })).toBeNull();
    expect(parseStoredQuizContent(null)).toBeNull();
  });

  it("écriture v2 seulement : un contenu v1 est refusé par le schéma d'écriture", () => {
    expect(quizContentSchema.safeParse(V1_CONTENT).success).toBe(false);
    expect(defaultQuizContent()).toMatchObject({
      schemaVersion: 2,
      capture: {
        mode: "before_result",
        fields: { firstName: "optional", lastName: "hidden", phone: "hidden" },
        extraFields: [],
      },
    });
  });

  it("points : entiers 0 à 10, un seul élément par profil ; listes du résultat ≤ 5 ; champs ≤ 5", () => {
    const { content, profileA } = publishableContent(TAGS);
    const withPoints = (profilePoints: unknown) => ({
      ...content,
      questions: content.questions.map((question) => ({
        ...question,
        answers: question.answers.map((answer) => ({ ...answer, profilePoints })),
      })),
    });
    expect(quizContentSchema.safeParse(withPoints([{ profileId: profileA, points: 0 }])).success).toBe(true);
    expect(quizContentSchema.safeParse(withPoints([{ profileId: profileA, points: 10 }])).success).toBe(true);
    expect(quizContentSchema.safeParse(withPoints([{ profileId: profileA, points: 11 }])).success).toBe(false);
    expect(quizContentSchema.safeParse(withPoints([{ profileId: profileA, points: 1.5 }])).success).toBe(false);
    expect(quizContentSchema.safeParse(withPoints([{ profileId: profileA, points: -1 }])).success).toBe(false);
    expect(
      quizContentSchema.safeParse(
        withPoints([
          { profileId: profileA, points: 1 },
          { profileId: profileA, points: 2 },
        ]),
      ).success,
    ).toBe(false);
    const [pA] = content.profiles;
    if (!pA) throw new Error("fixture");
    expect(
      quizContentSchema.safeParse({ ...content, profiles: [{ ...pA, strengths: ["1", "2", "3", "4", "5", "6"] }] })
        .success,
    ).toBe(false);
    const field = { id: randomUUID(), label: "Ville", required: false, type: "text" as const };
    const sixFields = Array.from({ length: 6 }, () => ({ ...field, id: randomUUID() }));
    expect(quizContentSchema.safeParse(withCapture(content, { extraFields: sixFields })).success).toBe(false);
    expect(quizContentSchema.safeParse(withCapture(content, { extraFields: [field, field] })).success).toBe(false);
  });

  it("priorité absente : 0 par défaut", () => {
    const { content } = publishableContent(TAGS);
    const { priority: _p, ...profile } = content.profiles[0] as (typeof content.profiles)[number];
    const parsed = quizContentSchema.parse({ ...content, profiles: [profile] });
    expect(parsed.profiles[0]?.priority).toBe(0);
  });
});
