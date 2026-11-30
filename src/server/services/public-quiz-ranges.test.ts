// Mode « par plage de score » côté services (ADR 006) — base blm_test : page publique, résultat, score affiché ou non,
// capture avant / après le résultat, Activité, refus sans écriture, publication, duplication, isolation.
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, interactions, quizSubmissions, quizVersions, quizzes } from "@/db/schema";
import { db } from "@/lib/db";
import { setProfileRange } from "@/lib/quiz-builder";
import { publicQuizEventSchema } from "@/server/schemas/public-quiz";
import type { QuizCapture, QuizContent } from "@/server/schemas/quiz-content";
import {
  captureQuizSubmission,
  completeQuizSubmission,
  getPublicQuiz,
  type PublishedQuiz,
  resolvePublishedQuiz,
  startQuizSubmission,
} from "@/server/services/public-quiz";
import { duplicateQuiz, getPublishIssues, getQuiz, publishQuiz, updateQuizDraft } from "@/server/services/quizzes";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
import {
  ageCompletion,
  ageSubmission,
  createPublishedQuiz,
  newSessionId,
  type QuizFixture,
  rangesContent,
  withCapture,
} from "@/test/quiz-fixtures";

let a: TestWorkspace;
let b: TestWorkspace;
let quizId: string;
let slug: string;
let fixture: QuizFixture;

const newEmail = () => `rng-${uniqueSuffix()}@test.invalid`;

/** Publie (ou republique) le quiz de A avec ce contenu. */
async function publishContent(content: QuizContent) {
  const saved = await updateQuizDraft(a.ctx(), { quizId, content });
  if (!saved.success) throw new Error("enregistrement");
  const published = await publishQuiz(a.ctx(), quizId);
  if (!published.success || published.data.status !== "published") throw new Error("publication");
}

async function setup(options: { showScore?: boolean; capture?: Partial<QuizCapture> } = {}) {
  ({ quizId, slug, fixture } = await createPublishedQuiz(a, `Talent ${uniqueSuffix()}`));
  let content = rangesContent(fixture.content, { showScore: options.showScore ?? true });
  if (options.capture) content = withCapture(content, options.capture);
  await publishContent(content);
  return content;
}

async function resolved(): Promise<PublishedQuiz> {
  const quiz = await resolvePublishedQuiz(slug);
  if (!quiz) throw new Error("quiz non publié");
  return quiz;
}

/** Réponses : première réponse de chaque question = (1, 2) = total 3 ; seconde = (4, 6) = total 10 ; mixte : 4 + 2 = 6. */
const lowAnswers = () => [fixture.answers[0]?.a as string, fixture.answers[1]?.a as string];
const highAnswers = () => [fixture.answers[0]?.b as string, fixture.answers[1]?.b as string];
const midAnswers = () => [fixture.answers[0]?.b as string, fixture.answers[1]?.a as string];

async function start(quiz: PublishedQuiz) {
  const sessionId = newSessionId();
  await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
  await ageSubmission(quiz.quizId, sessionId);
  return sessionId;
}

function completeEvent(sessionId: string, answerIds: string[], withContact: boolean) {
  const parsed = publicQuizEventSchema.parse({
    type: "complete",
    sessionId,
    answerIds,
    ...(withContact ? { contact: { email: newEmail(), consent: true } } : {}),
  });
  if (parsed.type !== "complete") throw new Error("type");
  return parsed;
}

const activitiesOfType = async (type: "quiz_completed") =>
  await db
    .select()
    .from(interactions)
    .where(and(eq(interactions.workspaceId, a.workspaceId), eq(interactions.type, type)));

beforeEach(async () => {
  a = await createTestWorkspace("rng-a");
  b = await createTestWorkspace("rng-b");
});
afterEach(cleanup);

describe("page publique : rien du calcul n'est exposé", () => {
  it("ni points, ni plages, ni profils, ni scoring ; showScore seul", async () => {
    await setup({ showScore: true });
    const view = await getPublicQuiz(slug);
    expect(view?.showScore).toBe(true);
    const json = JSON.stringify(view);
    for (const forbidden of ['"points"', "scoreRange", "scoring", "profilePoints", "profiles", "Bâtisseuse", "tagId"]) {
      expect(json).not.toContain(forbidden);
    }
    await publishContent(rangesContent(fixture.content, { showScore: false }));
    expect((await getPublicQuiz(slug))?.showScore).toBe(false);
  });
});

describe("résultat en mode plages, capture avant le résultat", () => {
  it("score affiché (showScore) ; profil de la plage ; Activité avec scoringMode, totalScore, maxScore, profileScores vides", async () => {
    await setup({ showScore: true });
    const quiz = await resolved();
    const sessionId = await start(quiz);
    const outcome = await completeQuizSubmission(quiz, completeEvent(sessionId, midAnswers(), true));
    // 4 + 2 = 6 : plage de A (Bâtisseuse) alors que les points par profil donneraient B (égalité 1-1, priorité 5)
    expect(outcome).toMatchObject({
      ok: true,
      submissionId: null,
      result: { title: "Vous êtes Bâtisseuse", score: { total: 6, max: 10 } },
    });
    const [submission] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.quizId, quizId));
    expect(submission).toMatchObject({ status: "completed", profileId: fixture.profileA });

    const [activity] = await activitiesOfType("quiz_completed");
    expect(activity?.metadata).toMatchObject({
      scoringMode: "ranges",
      totalScore: 6,
      maxScore: 10,
      profileScores: [],
      profileId: fixture.profileA,
    });
  });

  it("showScore désactivé : aucun score dans le résultat, mais l'Activité garde le score", async () => {
    await setup({ showScore: false });
    const quiz = await resolved();
    const outcome = await completeQuizSubmission(quiz, completeEvent(await start(quiz), highAnswers(), true));
    expect(outcome).toMatchObject({ ok: true, result: { score: null, title: "Vous êtes Visionnaire" } });
    expect(JSON.stringify(outcome)).not.toMatch(/total|"max"/);
    const [activity] = await activitiesOfType("quiz_completed");
    expect(activity?.metadata).toMatchObject({
      scoringMode: "ranges",
      totalScore: 10,
      maxScore: 10,
      profileScores: [],
    });
  });

  it("bornes des plages : 3 -> A, 6 -> A, 7 -> B, 10 -> B", async () => {
    await setup();
    const quiz = await resolved();
    const cases: [string[], string, number][] = [
      [lowAnswers(), fixture.profileA, 3],
      [midAnswers(), fixture.profileA, 6],
      [[fixture.answers[0]?.a as string, fixture.answers[1]?.b as string], fixture.profileB, 7],
      [highAnswers(), fixture.profileB, 10],
    ];
    for (const [ids, profileId, total] of cases) {
      const outcome = await completeQuizSubmission(quiz, completeEvent(await start(quiz), ids, true));
      expect(outcome.ok && outcome.result.score).toEqual({ total, max: 10 });
      const rows = await db.select().from(quizSubmissions).where(eq(quizSubmissions.quizId, quizId));
      expect(rows.some((row) => row.profileId === profileId)).toBe(true);
    }
  });
});

describe("capture après le résultat obligatoire avec showScore", () => {
  it("le score est visible avec titre et texte, les listes restent verrouillées ; la capture rend le même score", async () => {
    await setup({ showScore: true, capture: { mode: "after_result_required" } });
    const quiz = await resolved();
    const sessionId = await start(quiz);
    const outcome = await completeQuizSubmission(quiz, completeEvent(sessionId, highAnswers(), false));
    if (!outcome.ok || !outcome.submissionId) throw new Error(JSON.stringify(outcome));
    expect(outcome.result).toMatchObject({ score: { total: 10, max: 10 }, details: null });
    expect(JSON.stringify(outcome)).not.toMatch(/Créativité|Finir ce qui est commencé/);
    expect(await db.select().from(contacts).where(eq(contacts.workspaceId, a.workspaceId))).toHaveLength(0);

    await ageCompletion(outcome.submissionId, 10);
    const event = publicQuizEventSchema.parse({
      type: "capture",
      sessionId,
      submissionId: outcome.submissionId,
      contact: { email: newEmail(), consent: true },
    });
    if (event.type !== "capture") throw new Error("type");
    const captured = await captureQuizSubmission(quiz, event);
    expect(captured).toMatchObject({ ok: true, result: { score: { total: 10, max: 10 } } });
    expect(captured.ok && captured.result.details).not.toBeNull();
    const [activity] = await activitiesOfType("quiz_completed");
    expect(activity?.metadata).toMatchObject({
      scoringMode: "ranges",
      totalScore: 10,
      maxScore: 10,
      profileScores: [],
    });
  });
});

describe("aucun profil pour le score : refus sans écriture (fail secure)", () => {
  it("une version aux plages incomplètes est refusée (400 côté route) et n'écrit rien", async () => {
    const content = await setup({ capture: { mode: "before_result" } });
    // Version non publiable (trou), insérée directement : situation impossible via `publishQuiz`
    const hole = setProfileRange(content, fixture.profileB, { min: 8, max: 10 });
    const latest = (await resolved()).version.number;
    await db.insert(quizVersions).values({
      workspaceId: a.workspaceId,
      quizId,
      versionNumber: latest + 1,
      title: "Trou",
      content: hole,
      consentVersion: 1,
    });
    const quiz = await resolved();
    expect(quiz.version.number).toBe(latest + 1);
    const sessionId = await start(quiz);
    // (A, B) = 7 : aucun profil
    const outcome = await completeQuizSubmission(
      quiz,
      completeEvent(sessionId, [fixture.answers[0]?.a as string, fixture.answers[1]?.b as string], true),
    );
    expect(outcome).toEqual({ ok: false, reason: "INVALID" });
    expect(await db.select().from(contacts).where(eq(contacts.workspaceId, a.workspaceId))).toHaveLength(0);
    expect(await activitiesOfType("quiz_completed")).toHaveLength(0);
    const [submission] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.quizId, quizId));
    expect(submission?.status).toBe("started");
    expect(submission?.profileId).toBeNull();
  });
});

describe("publication et brouillon", () => {
  it("un trou de plage bloque la publication, un chevauchement non", async () => {
    await setup();
    const content = rangesContent(fixture.content);
    await updateQuizDraft(a.ctx(), {
      quizId,
      content: setProfileRange(content, fixture.profileB, { min: 8, max: 10 }),
    });
    const blocked = await getPublishIssues(a.ctx(), quizId);
    expect(blocked.success && blocked.data.map((i) => i.code)).toEqual(["RANGE_GAP"]);
    const outcome = await publishQuiz(a.ctx(), quizId);
    expect(outcome).toMatchObject({ success: true, data: { status: "blocked" } });

    await updateQuizDraft(a.ctx(), {
      quizId,
      content: setProfileRange(content, fixture.profileB, { min: 5, max: 10 }),
    });
    const overlap = await publishQuiz(a.ctx(), quizId);
    expect(overlap).toMatchObject({ success: true, data: { status: "published" } });
  });

  it("aucune version fantôme : un brouillon v2 relu sans les nouveaux champs égale la version publiée", async () => {
    ({ quizId, slug, fixture } = await createPublishedQuiz(a, `Talent ${uniqueSuffix()}`));
    // Forme enregistrée avant l'ADR 006, écrite directement dans le brouillon
    const legacy = JSON.parse(JSON.stringify(fixture.content)) as Record<string, unknown>;
    delete legacy.scoring;
    for (const profile of legacy.profiles as Record<string, unknown>[]) delete profile.scoreRange;
    for (const question of legacy.questions as { answers: Record<string, unknown>[] }[]) {
      for (const answer of question.answers) delete answer.points;
    }
    await db.update(quizzes).set({ content: legacy }).where(eq(quizzes.id, quizId));
    const republished = await publishQuiz(a.ctx(), quizId);
    expect(republished).toMatchObject({ success: true, data: { status: "published", versionCreated: false } });
    expect(await db.select().from(quizVersions).where(eq(quizVersions.quizId, quizId))).toHaveLength(1);
  });

  it("un quiz publié en mode profils se comporte comme avant (pas de score, points par profil dans l'Activité)", async () => {
    ({ quizId, slug, fixture } = await createPublishedQuiz(a, `Talent ${uniqueSuffix()}`));
    const quiz = await resolved();
    const outcome = await completeQuizSubmission(quiz, completeEvent(await start(quiz), lowAnswers(), true));
    expect(outcome).toMatchObject({ ok: true, result: { score: null, title: "Vous êtes Bâtisseuse" } });
    const [activity] = await activitiesOfType("quiz_completed");
    expect(activity?.metadata).toMatchObject({ scoringMode: "profiles", totalScore: null, maxScore: null });
    expect(activity?.metadata).toMatchObject({ profileScores: [expect.anything(), expect.anything()] });
  });
});

describe("la version de la participation fait foi (pas le brouillon, pas la version courante)", () => {
  it("republication en cours de route : résultat et score restent ceux de la version démarrée, y compris à la capture", async () => {
    const content = await setup({ showScore: true, capture: { mode: "after_result_required" } });
    const quizV1 = await resolved();
    const sessionId = await start(quizV1);

    // Le coach republie : même réponses (A, B) = 7, mais plages inversées et score masqué
    let changed = setProfileRange(content, fixture.profileA, { min: 7, max: 10 });
    changed = setProfileRange(changed, fixture.profileB, { min: 3, max: 6 });
    await publishContent({ ...changed, scoring: { mode: "ranges", showScore: false } });
    // Puis modifie encore le brouillon sans publier
    await updateQuizDraft(a.ctx(), {
      quizId,
      content: { ...changed, scoring: { mode: "profiles", showScore: false } },
    });
    expect((await resolved()).version.number).toBe(quizV1.version.number + 1);

    const mixed = [fixture.answers[0]?.a as string, fixture.answers[1]?.b as string]; // 1 + 6 = 7
    const outcome = await completeQuizSubmission(quizV1, completeEvent(sessionId, mixed, false));
    if (!outcome.ok || !outcome.submissionId) throw new Error(JSON.stringify(outcome));
    // Version 1 : 7 -> B, score affiché
    expect(outcome.result).toMatchObject({ title: "Vous êtes Visionnaire", score: { total: 7, max: 10 } });

    await ageCompletion(outcome.submissionId, 10);
    const event = publicQuizEventSchema.parse({
      type: "capture",
      sessionId,
      submissionId: outcome.submissionId,
      contact: { email: newEmail(), consent: true },
    });
    if (event.type !== "capture") throw new Error("type");
    const captured = await captureQuizSubmission(await resolved(), event);
    expect(captured).toMatchObject({
      ok: true,
      result: { title: "Vous êtes Visionnaire", score: { total: 7, max: 10 } },
    });
    const [activity] = await activitiesOfType("quiz_completed");
    expect(activity?.metadata).toMatchObject({
      scoringMode: "ranges",
      totalScore: 7,
      maxScore: 10,
      versionNumber: quizV1.version.number,
    });
  });
});

describe("version publiée avant l'ADR 006 (forme sans scoring, points ni scoreRange)", () => {
  it("lue en mode profils : même profil qu'avant, aucun score, points par profil dans l'Activité", async () => {
    ({ quizId, slug, fixture } = await createPublishedQuiz(a, `Talent ${uniqueSuffix()}`));
    const legacy = JSON.parse(JSON.stringify(fixture.content)) as Record<string, unknown>;
    delete legacy.scoring;
    for (const profile of legacy.profiles as Record<string, unknown>[]) delete profile.scoreRange;
    for (const question of legacy.questions as { answers: Record<string, unknown>[] }[]) {
      for (const answer of question.answers) delete answer.points;
    }
    const latest = (await resolved()).version.number;
    await db.insert(quizVersions).values({
      workspaceId: a.workspaceId,
      quizId,
      versionNumber: latest + 1,
      title: "Ancienne forme",
      content: legacy,
      consentVersion: 1,
    });
    const quiz = await resolved();
    expect(quiz.version.number).toBe(latest + 1);
    expect(JSON.stringify(await getPublicQuiz(slug))).not.toMatch(/scoring|scoreRange|"points"/);

    // 27 combinaisons de la version v1 sont couvertes dans le moteur ; ici, bout en bout sur les 4 chemins
    const choices: [string, string][] = [
      [fixture.answers[0]?.a as string, fixture.answers[1]?.a as string],
      [fixture.answers[0]?.b as string, fixture.answers[1]?.b as string],
    ];
    const expected = ["Vous êtes Bâtisseuse", "Vous êtes Visionnaire"];
    for (const [index, ids] of choices.entries()) {
      const outcome = await completeQuizSubmission(quiz, completeEvent(await start(quiz), ids, true));
      expect(outcome).toMatchObject({ ok: true, result: { title: expected[index], score: null } });
    }
    const activities = await activitiesOfType("quiz_completed");
    expect(activities).toHaveLength(2);
    for (const activity of activities) {
      expect(activity.metadata).toMatchObject({ scoringMode: "profiles", totalScore: null, maxScore: null });
    }
  });
});

describe("duplication et isolation", () => {
  it("la copie garde le mode, le score affiché, les points et les plages", async () => {
    const content = await setup({ showScore: true });
    const copy = await duplicateQuiz(a.ctx(), quizId);
    expect(copy.success).toBe(true);
    if (!copy.success) return;
    expect(copy.data.content.scoring).toEqual({ mode: "ranges", showScore: true });
    expect(copy.data.content.profiles.map((p) => p.scoreRange)).toEqual(content.profiles.map((p) => p.scoreRange));
    expect(copy.data.content.questions.flatMap((q) => q.answers.map((x) => x.points))).toEqual([1, 4, 2, 6]);
  });

  it("un autre workspace ne peut ni dupliquer ni lire un quiz en mode plages", async () => {
    await setup();
    expect(await duplicateQuiz(b.ctx(), quizId)).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await getQuiz(b.ctx(), quizId)).toBeNull();
    expect(await getPublishIssues(b.ctx(), quizId)).toMatchObject({ success: false, code: "NOT_FOUND" });
  });
});
