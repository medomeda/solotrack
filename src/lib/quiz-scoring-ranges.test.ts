// Mode « par plage de score » (ADR 006) : contenu, moteur, couverture, contrôles de publication, vues, helpers.
import { describe, expect, it } from "vitest";

import {
  autoDistributeRanges,
  distributeProfileRanges,
  removeProfile,
  setAnswerScore,
  setProfileRange,
  setScoringMode,
  setShowScore,
} from "@/lib/quiz-builder";
import {
  buildResultView,
  computeResult,
  type PublishIssue,
  pickProfileByRange,
  quizScoreBounds,
  quizScoreWarnings,
  rangeCoverage,
  resultScoreOf,
  toPublicContent,
  validateForPublish,
} from "@/lib/quiz-engine";
import {
  isSameQuizContent,
  parseStoredQuizContent,
  type QuizContent,
  quizContentSchema,
  quizScoreRangeSchema,
  upgradeQuizContentV1,
} from "@/server/schemas/quiz-content";
import { quizContentSchemaV1 } from "@/server/schemas/quiz-content-v1";
import { cloneQuizContentWithNewIds } from "@/server/services/quizzes";
import { publishableContent, rangesContent } from "@/test/quiz-fixtures";

import { randomUUID } from "node:crypto";

const TAGS = new Set<string>();
function base() {
  const tagIds = [randomUUID(), randomUUID()];
  for (const id of tagIds) TAGS.add(id);
  return publishableContent(tagIds);
}
/** Contenu en mode plages : A = 3..6 (priorité 0), B = 7..10 (priorité 5) ; scores possibles 3 à 10. */
function ranges(options?: { showScore?: boolean }) {
  const fixture = base();
  return { ...fixture, content: rangesContent(fixture.content, options) };
}
const codes = (issues: PublishIssue[]) => issues.map((issue) => issue.code);
const validate = (content: QuizContent) => validateForPublish({ title: "Quiz", content, tagIds: TAGS });

describe("contenu v2 : champs ajoutés avec défaut (ADR 006 §1)", () => {
  it("un contenu v2 sans scoring / points / scoreRange est lu en mode profils, sans changement de comportement", () => {
    const { content, answers, profileA } = base();
    // Forme enregistrée avant l'ADR 006 : les trois champs n'existent pas
    const legacy = JSON.parse(JSON.stringify(content)) as Record<string, unknown>;
    delete legacy.scoring;
    for (const profile of legacy.profiles as Record<string, unknown>[]) delete profile.scoreRange;
    for (const question of legacy.questions as { answers: Record<string, unknown>[] }[]) {
      for (const answer of question.answers) delete answer.points;
    }
    const parsed = parseStoredQuizContent(legacy);
    expect(parsed).not.toBeNull();
    if (!parsed) return;
    expect(parsed.scoring).toEqual({ mode: "profiles", showScore: false });
    expect(parsed.profiles.every((profile) => profile.scoreRange === null)).toBe(true);
    expect(parsed.questions.every((q) => q.answers.every((a) => a.points === 0))).toBe(true);
    // Non-régression : même profil et mêmes points par profil qu'avant, pas de score
    const ids = [answers[0]?.a as string, answers[1]?.a as string];
    expect(computeResult(parsed, ids)).toEqual(computeResult(content, ids));
    expect(computeResult(parsed, ids)).toMatchObject({
      ok: true,
      profileId: profileA,
      totalScore: null,
      maxScore: null,
    });
    // Aucune version fantôme : brouillon sans `scoring` et version identique relue sont égaux
    expect(isSameQuizContent(parsed, content)).toBe(true);
    expect(isSameQuizContent(parsed, quizContentSchema.parse(JSON.parse(JSON.stringify(parsed))))).toBe(true);
  });

  it("une conversion v1 renseigne les valeurs par défaut (mode profils, 0 point, aucune plage)", () => {
    const profile = randomUUID();
    const answer = randomUUID();
    const v1 = quizContentSchemaV1.parse({
      schemaVersion: 1,
      introduction: "",
      questions: [{ id: randomUUID(), text: "Q", answers: [{ id: answer, text: "R", profileId: profile }] }],
      profiles: [
        { id: profile, name: "P", priority: 0, resultTitle: "", resultText: "", tagId: null, ctaLabel: "", ctaUrl: "" },
      ],
      capture: { text: "", consentLabel: "", heardFrom: { enabled: false, options: [], allowOther: false } },
    });
    const upgraded = upgradeQuizContentV1(v1);
    expect(upgraded.scoring).toEqual({ mode: "profiles", showScore: false });
    expect(upgraded.profiles[0]?.scoreRange).toBeNull();
    expect(upgraded.questions[0]?.answers[0]?.points).toBe(0);
    expect(quizContentSchema.safeParse(upgraded).success).toBe(true);
  });

  it("bornes : points 0..10 entiers, plage 0..300 entière, mode connu, clés inconnues refusées", () => {
    const { content } = ranges();
    const withPoints = (points: number) => ({
      ...content,
      questions: content.questions.map((q) => ({ ...q, answers: q.answers.map((a) => ({ ...a, points })) })),
    });
    expect(quizContentSchema.safeParse(withPoints(10)).success).toBe(true);
    expect(quizContentSchema.safeParse(withPoints(11)).success).toBe(false);
    expect(quizContentSchema.safeParse(withPoints(-1)).success).toBe(false);
    expect(quizContentSchema.safeParse(withPoints(1.5)).success).toBe(false);
    expect(quizScoreRangeSchema.safeParse({ min: 0, max: 300 }).success).toBe(true);
    expect(quizScoreRangeSchema.safeParse({ min: 0, max: 301 }).success).toBe(false);
    expect(quizScoreRangeSchema.safeParse({ min: -1, max: 3 }).success).toBe(false);
    expect(quizScoreRangeSchema.safeParse({ min: 1, max: 3, extra: 1 }).success).toBe(false);
    // min > max : admis en brouillon (contrôle de publication)
    expect(quizScoreRangeSchema.safeParse({ min: 5, max: 2 }).success).toBe(true);
    expect(quizContentSchema.safeParse({ ...content, scoring: { mode: "autre", showScore: false } }).success).toBe(
      false,
    );
    expect(quizContentSchema.safeParse({ ...content, scoring: { mode: "ranges" } }).success).toBe(true);
  });
});

describe("bascule de mode sans perte (ADR 006 §2)", () => {
  it("aller-retour : aucune donnée perdue, chaque mode ne lit que son jeu", () => {
    const { content, answers, profileA, profileB } = ranges();
    const back = setScoringMode(setScoringMode(content, "profiles"), "ranges");
    expect(back).toEqual(content);

    const asProfiles = setScoringMode(content, "profiles");
    // Le jeu des plages est intact mais ignoré : égalité 1-1 en points par profil, priorité de B
    expect(asProfiles.profiles.map((p) => p.scoreRange)).toEqual(content.profiles.map((p) => p.scoreRange));
    const ids = [answers[0]?.b as string, answers[1]?.a as string];
    expect(computeResult(asProfiles, ids)).toMatchObject({ ok: true, profileId: profileB, totalScore: null });
    // En mode plages, le total 4 + 2 = 6 désigne A, quels que soient les points par profil
    expect(computeResult(content, ids)).toMatchObject({ ok: true, profileId: profileA, totalScore: 6, maxScore: 10 });
    // `scores` par profil reste calculé dans les deux modes
    const ok = computeResult(content, ids);
    expect(ok.ok && ok.scores).toEqual({ [profileA]: 1, [profileB]: 1 });
  });

  it("setShowScore et setScoringMode ne touchent pas à l'autre réglage", () => {
    const { content } = ranges({ showScore: false });
    expect(setShowScore(content, true).scoring).toEqual({ mode: "ranges", showScore: true });
    expect(setScoringMode(setShowScore(content, true), "profiles").scoring).toEqual({
      mode: "profiles",
      showScore: true,
    });
  });
});

describe("quizScoreBounds", () => {
  it("somme des plus petits / plus grands points par question ; question sans réponse = 0", () => {
    const { content } = ranges();
    expect(quizScoreBounds(content)).toEqual({ min: 3, max: 10 });
    const withEmpty = {
      ...content,
      questions: [...content.questions, { id: randomUUID(), text: "Vide", answers: [] }],
    };
    expect(quizScoreBounds(withEmpty)).toEqual({ min: 3, max: 10 });
    expect(quizScoreBounds({ questions: [] })).toEqual({ min: 0, max: 0 });
  });
});

describe("pickProfileByRange", () => {
  const profile = (id: string, priority: number, range: [number, number] | null) => ({
    id,
    priority,
    scoreRange: range ? { min: range[0], max: range[1] } : null,
  });

  it("bornes incluses, hors plage et plage nulle = aucun profil", () => {
    const profiles = [profile("a", 0, [0, 12]), profile("b", 0, [13, 24]), profile("c", 0, null)];
    expect(pickProfileByRange(profiles, 0)).toBe("a");
    expect(pickProfileByRange(profiles, 12)).toBe("a");
    expect(pickProfileByRange(profiles, 13)).toBe("b");
    expect(pickProfileByRange(profiles, 24)).toBe("b");
    expect(pickProfileByRange(profiles, 25)).toBeNull();
    expect(pickProfileByRange([profile("x", 0, [9, 3])], 5)).toBeNull();
  });

  it("chevauchement : priorité la plus haute, puis plus petit index", () => {
    const profiles = [profile("a", 1, [0, 10]), profile("b", 5, [5, 15]), profile("c", 5, [5, 15])];
    expect(pickProfileByRange(profiles, 3)).toBe("a");
    expect(pickProfileByRange(profiles, 7)).toBe("b");
    expect(pickProfileByRange(profiles, 12)).toBe("b");
    expect(pickProfileByRange([profile("a", 0, [0, 5]), profile("b", 0, [5, 9])], 5)).toBe("a");
  });
});

describe("computeResult en mode plages", () => {
  it("total, maximum et profil de la plage ; mêmes validations de réponses", () => {
    const { content, answers, profileA, profileB } = ranges();
    const [q1, q2] = answers;
    const ab = computeResult(content, [q1?.a as string, q2?.b as string]);
    expect(ab).toMatchObject({ ok: true, profileId: profileB, totalScore: 7, maxScore: 10 });
    const ba = computeResult(content, [q1?.b as string, q2?.a as string]);
    expect(ba).toMatchObject({ ok: true, profileId: profileA, totalScore: 6, maxScore: 10 });
    expect(computeResult(content, [q1?.b as string, q2?.b as string])).toMatchObject({
      profileId: profileB,
      totalScore: 10,
    });
    expect(computeResult(content, [q1?.a as string])).toEqual({ ok: false, error: "MISSING" });
    expect(computeResult(content, [q1?.a as string, q1?.b as string])).toEqual({ ok: false, error: "DUPLICATE" });
    expect(computeResult(content, [q1?.a as string, randomUUID()])).toEqual({ ok: false, error: "UNKNOWN" });
  });

  it("aucun profil ne contient le total : NO_PROFILE, jamais de profil deviné", () => {
    const { content, answers } = ranges();
    const trou = setProfileRange(content, content.profiles[1]?.id as string, { min: 8, max: 10 });
    // (A, B) = 7 n'appartient plus à aucune plage
    expect(computeResult(trou, [answers[0]?.a as string, answers[1]?.b as string])).toEqual({
      ok: false,
      error: "NO_PROFILE",
    });
    expect(computeResult({ ...content, profiles: [] }, [answers[0]?.a as string, answers[1]?.a as string])).toEqual({
      ok: false,
      error: "NO_PROFILE",
    });
  });

  it("chevauchement : le profil prioritaire l'emporte", () => {
    const { content, answers, profileA, profileB } = ranges();
    const overlap = setProfileRange(content, profileA, { min: 3, max: 10 });
    expect(computeResult(overlap, [answers[0]?.b as string, answers[1]?.b as string])).toMatchObject({
      profileId: profileB,
    });
    expect(computeResult(overlap, [answers[0]?.a as string, answers[1]?.a as string])).toMatchObject({
      profileId: profileA,
    });
  });

  it("resultScoreOf : score seulement en mode plages avec showScore", () => {
    const shown = ranges({ showScore: true });
    const hidden = ranges({ showScore: false });
    const ids = (f: typeof shown) => [f.answers[0]?.b as string, f.answers[1]?.b as string];
    const a = computeResult(shown.content, ids(shown));
    const b = computeResult(hidden.content, ids(hidden));
    if (!a.ok || !b.ok) throw new Error("calcul");
    expect(resultScoreOf(shown.content, a)).toEqual({ total: 10, max: 10 });
    expect(resultScoreOf(hidden.content, b)).toBeNull();
    // showScore sans effet en mode profils
    expect(resultScoreOf(setScoringMode(shown.content, "profiles"), a)).toBeNull();
    expect(resultScoreOf(setScoringMode(shown.content, "profiles"), { totalScore: null, maxScore: null })).toBeNull();
  });
});

describe("rangeCoverage et avertissements", () => {
  it("couverture complète : rien à signaler ; l'intervalle est celui des scores atteignables (min non nul)", () => {
    const { content } = ranges();
    expect(rangeCoverage(content)).toEqual({
      min: 3,
      max: 10,
      gaps: [],
      overlaps: [],
      missing: [],
      invalid: [],
      unreachable: [],
    });
    expect(quizScoreWarnings(content)).toEqual([]);
  });

  it("trous contigus, un seul intervalle par trou ; plages manquantes ou invalides ignorées", () => {
    const { content, profileA, profileB } = ranges();
    const trous = setProfileRange(setProfileRange(content, profileA, { min: 4, max: 5 }), profileB, { min: 8, max: 9 });
    expect(rangeCoverage(trous).gaps).toEqual([
      [3, 3],
      [6, 7],
      [10, 10],
    ]);
    const missing = setProfileRange(content, profileB, null);
    expect(rangeCoverage(missing)).toMatchObject({ missing: [profileB], gaps: [[7, 10]] });
    const invalid = setProfileRange(content, profileB, { min: 10, max: 7 });
    expect(rangeCoverage(invalid)).toMatchObject({ invalid: [profileB], gaps: [[7, 10]], unreachable: [] });
  });

  it("chevauchement : signalé, non bloquant ; plage jamais obtenue : signalée", () => {
    const { content, profileA, profileB } = ranges();
    const overlap = setProfileRange(content, profileA, { min: 3, max: 8 });
    expect(rangeCoverage(overlap).overlaps).toEqual([[7, 8]]);
    expect(validate(overlap)).toEqual(validate(content));
    const warnings = quizScoreWarnings(overlap);
    expect(warnings).toHaveLength(1);
    expect(warnings[0]).toMatchObject({ code: "RANGE_OVERLAP", from: 7, to: 8, profileIds: [profileA, profileB] });
    expect(warnings[0]?.message).toContain("Les scores 7 à 8");

    // Plage entièrement hors des scores atteignables
    const out = setProfileRange(content, profileA, { min: 100, max: 120 });
    expect(rangeCoverage(out).unreachable).toEqual([profileA]);
    expect(quizScoreWarnings(out).map((w) => w.code)).toContain("RANGE_UNREACHABLE");
    // Entièrement recouverte par un profil prioritaire (B, priorité 5)
    const covered = setProfileRange(setProfileRange(content, profileA, { min: 7, max: 8 }), profileB, {
      min: 3,
      max: 10,
    });
    expect(rangeCoverage(covered).unreachable).toEqual([profileA]);
    // Aucun avertissement en mode profils
    expect(quizScoreWarnings(setScoringMode(overlap, "profiles"))).toEqual([]);
  });
});

describe("contrôles de publication selon le mode", () => {
  it("mode plages complet : publiable", () => {
    expect(validate(ranges().content)).toEqual([]);
  });

  it("SCORE_ALL_ZERO à l'étape Questions", () => {
    const { content } = ranges();
    const zero = {
      ...content,
      questions: content.questions.map((q) => ({ ...q, answers: q.answers.map((a) => ({ ...a, points: 0 })) })),
    };
    const issues = validate(zero);
    expect(issues.filter((i) => i.code === "SCORE_ALL_ZERO")).toEqual([
      expect.objectContaining({ step: "questions", code: "SCORE_ALL_ZERO" }),
    ]);
    // En mode profils, jamais
    expect(codes(validate(setScoringMode(zero, "profiles")))).not.toContain("SCORE_ALL_ZERO");
  });

  it("RANGE_MISSING et RANGE_INVALID rattachés au profil, étape Résultats", () => {
    const { content, profileA, profileB } = ranges();
    const issues = validate(setProfileRange(setProfileRange(content, profileA, null), profileB, { min: 9, max: 8 }));
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ step: "resultats", code: "RANGE_MISSING", profileId: profileA }),
        expect.objectContaining({ step: "resultats", code: "RANGE_INVALID", profileId: profileB }),
      ]),
    );
  });

  it("RANGE_GAP : un problème par trou, message avec les scores possibles", () => {
    const { content, profileA, profileB } = ranges();
    const trous = setProfileRange(setProfileRange(content, profileA, { min: 4, max: 5 }), profileB, { min: 8, max: 9 });
    const gaps = validate(trous).filter((i) => i.code === "RANGE_GAP");
    expect(gaps).toHaveLength(3);
    expect(gaps.every((g) => g.step === "resultats")).toBe(true);
    expect(gaps[0]).toMatchObject({ scoreFrom: 3, scoreTo: 3 });
    expect(gaps[0]?.message).toBe("Le score 3 ne mène à aucun profil (les scores possibles vont de 3 à 10).");
    expect(gaps[1]?.message).toBe("Les scores 6 à 7 ne mènent à aucun profil (les scores possibles vont de 3 à 10).");
  });

  it("mode plages : les contrôles par points de profil ne s'appliquent pas", () => {
    const { content, profileA } = ranges();
    // Jeu inactif sabordé : points nuls, profil supprimé visé, profil jamais obtenu
    const sabotaged: QuizContent = {
      ...content,
      questions: content.questions.map((q) => ({
        ...q,
        answers: q.answers.map((a) => ({ ...a, profilePoints: [{ profileId: randomUUID(), points: 0 }] })),
      })),
    };
    expect(validate(sabotaged)).toEqual([]);
    // Les mêmes données en mode profils échouent bien
    const asProfiles = codes(validate(setScoringMode(sabotaged, "profiles")));
    expect(asProfiles).toEqual(
      expect.arrayContaining(["ANSWER_WITHOUT_POINTS", "ANSWER_UNKNOWN_PROFILE", "PROFILE_UNREACHABLE"]),
    );
    expect(profileA).toBeTruthy();
  });

  it("mode profils : aucun contrôle de plage, plages absentes ou invalides sans effet", () => {
    const { content, profileA } = ranges();
    const profiles = setProfileRange(setScoringMode(content, "profiles"), profileA, { min: 9, max: 1 });
    expect(validate(profiles)).toEqual([]);
    expect(validate(setProfileRange(profiles, profileA, null))).toEqual([]);
  });

  it("les autres contrôles restent communs aux deux modes", () => {
    const { content } = ranges();
    const issues = validateForPublish({ title: " ", content: { ...content, profiles: [] }, tagIds: TAGS });
    expect(codes(issues)).toEqual(expect.arrayContaining(["TITLE_EMPTY", "NO_PROFILE"]));
  });
});

describe("vues publiques", () => {
  it("toPublicContent : ni points, ni plages, ni profils, ni scoring ; showScore seul réglage exposé", () => {
    const { content } = ranges({ showScore: true });
    const publicContent = toPublicContent(content);
    expect(publicContent.showScore).toBe(true);
    const json = JSON.stringify(publicContent);
    for (const forbidden of [
      '"points"',
      "scoreRange",
      "scoring",
      "profilePoints",
      "profiles",
      "tagId",
      "Bâtisseuse",
      '"mode":"ranges"',
    ]) {
      expect(json).not.toContain(forbidden);
    }
    expect(toPublicContent(ranges({ showScore: false }).content).showScore).toBe(false);
    // showScore sans effet en mode profils
    expect(toPublicContent(setScoringMode(content, "profiles")).showScore).toBe(false);
  });

  it("buildResultView : score avec titre et texte, jamais verrouillé ; absent par défaut", () => {
    const { content } = ranges();
    const profile = content.profiles[0];
    if (!profile) throw new Error("fixture");
    expect(buildResultView(profile, { isLocked: false }).score).toBeNull();
    const locked = buildResultView(profile, { isLocked: true, score: { total: 7, max: 10 } });
    expect(locked).toMatchObject({ score: { total: 7, max: 10 }, details: null, text: profile.resultText });
    expect(buildResultView(profile, { isLocked: false, score: { total: 7, max: 10 } }).details).not.toBeNull();
  });
});

describe("helpers du constructeur", () => {
  it("setAnswerScore borne à 0..10, entier, sans toucher profilePoints", () => {
    const { content } = ranges();
    const answer = content.questions[0]?.answers[0];
    if (!answer) throw new Error("fixture");
    expect(setAnswerScore(answer, 7).points).toBe(7);
    expect(setAnswerScore(answer, 99).points).toBe(10);
    expect(setAnswerScore(answer, -3).points).toBe(0);
    expect(setAnswerScore(answer, 2.6).points).toBe(3);
    expect(setAnswerScore(answer, Number.NaN).points).toBe(0);
    expect(setAnswerScore(answer, 4).profilePoints).toEqual(answer.profilePoints);
  });

  it("setProfileRange borne à 0..300, accepte min > max (brouillon), null retire, profil inconnu ignoré", () => {
    const { content, profileA, profileB } = ranges();
    expect(setProfileRange(content, profileA, { min: -5, max: 999 }).profiles[0]?.scoreRange).toEqual({
      min: 0,
      max: 300,
    });
    expect(setProfileRange(content, profileA, { min: 9, max: 2 }).profiles[0]?.scoreRange).toEqual({ min: 9, max: 2 });
    expect(setProfileRange(content, profileA, null).profiles[0]?.scoreRange).toBeNull();
    expect(setProfileRange(content, randomUUID(), { min: 1, max: 2 })).toEqual(content);
    expect(setProfileRange(content, profileA, { min: 1, max: 2 }).profiles[1]?.scoreRange).toEqual(
      content.profiles.find((p) => p.id === profileB)?.scoreRange,
    );
  });

  it("autoDistributeRanges : plages contiguës, reste sur les premières, plus de profils que de scores", () => {
    expect(autoDistributeRanges(["a", "b", "c"], 0, 9)).toEqual([
      { profileId: "a", scoreRange: { min: 0, max: 3 } },
      { profileId: "b", scoreRange: { min: 4, max: 6 } },
      { profileId: "c", scoreRange: { min: 7, max: 9 } },
    ]);
    expect(autoDistributeRanges(["a", "b"], 5, 40)).toEqual([
      { profileId: "a", scoreRange: { min: 5, max: 22 } },
      { profileId: "b", scoreRange: { min: 23, max: 40 } },
    ]);
    expect(autoDistributeRanges(["a", "b", "c"], 4, 5)).toEqual([
      { profileId: "a", scoreRange: { min: 4, max: 4 } },
      { profileId: "b", scoreRange: { min: 5, max: 5 } },
      { profileId: "c", scoreRange: null },
    ]);
    expect(autoDistributeRanges([], 0, 9)).toEqual([]);
  });

  it("distributeProfileRanges couvre exactement les scores possibles, sans trou ni chevauchement", () => {
    const { content } = ranges();
    const distributed = distributeProfileRanges(
      setProfileRange(
        setProfileRange(content, content.profiles[0]?.id as string, null),
        content.profiles[1]?.id as string,
        null,
      ),
    );
    const coverage = rangeCoverage(distributed);
    expect(coverage.gaps).toEqual([]);
    expect(coverage.overlaps).toEqual([]);
    expect(coverage.missing).toEqual([]);
    expect(distributed.profiles.map((p) => p.scoreRange)).toEqual([
      { min: 3, max: 6 },
      { min: 7, max: 10 },
    ]);
  });

  it("removeProfile emporte la plage du profil", () => {
    const { content, profileA } = ranges();
    const next = removeProfile(content, profileA);
    expect(next.profiles.map((p) => p.id)).not.toContain(profileA);
    expect(next.profiles).toHaveLength(1);
  });
});

describe("duplication (ADR 006 §9)", () => {
  it("copie scoring, points et plages par valeur, nouveaux identifiants", () => {
    const { content } = ranges({ showScore: true });
    const clone = cloneQuizContentWithNewIds(content);
    expect(clone.scoring).toEqual({ mode: "ranges", showScore: true });
    expect(clone.scoring).not.toBe(content.scoring);
    expect(clone.questions.flatMap((q) => q.answers.map((a) => a.points))).toEqual(
      content.questions.flatMap((q) => q.answers.map((a) => a.points)),
    );
    expect(clone.profiles.map((p) => p.scoreRange)).toEqual(content.profiles.map((p) => p.scoreRange));
    expect(clone.profiles[0]?.scoreRange).not.toBe(content.profiles[0]?.scoreRange);
    expect(clone.profiles[0]?.id).not.toBe(content.profiles[0]?.id);
    // Le jeu inactif (profilePoints) suit aussi, remappé sur les nouveaux profils
    const clonedIds = new Set(clone.profiles.map((p) => p.id));
    expect(
      clone.questions.every((q) => q.answers.every((a) => a.profilePoints.every((e) => clonedIds.has(e.profileId)))),
    ).toBe(true);
    expect(quizContentSchema.safeParse(clone).success).toBe(true);
    // Les deux contenus restent calculables à l'identique
    const original = computeResult(
      content,
      content.questions.map((q) => q.answers[1]?.id as string),
    );
    const copy = computeResult(
      clone,
      clone.questions.map((q) => q.answers[1]?.id as string),
    );
    expect(original.ok && copy.ok && original.totalScore === copy.totalScore).toBe(true);
  });
});
