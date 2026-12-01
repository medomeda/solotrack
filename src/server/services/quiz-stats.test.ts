// Statistiques d'un quiz : comptages cohérents avec un parcours de test, origine du trafic, période, isolation.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { quizSubmissions } from "@/db/schema";
import { db } from "@/lib/db";
import { publicQuizEventSchema } from "@/server/schemas/public-quiz";
import {
  captureQuizSubmission,
  completeQuizSubmission,
  type PublishedQuiz,
  recordQuizVisit,
  resolvePublishedQuiz,
  startQuizSubmission,
} from "@/server/services/public-quiz";
import { getQuizStats } from "@/server/services/quiz-stats";
import { createQuiz, publishQuiz, updateQuizDraft } from "@/server/services/quizzes";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
import {
  ageCompletion,
  ageSubmission,
  createPublishedQuiz,
  newSessionId,
  type QuizFixture,
  withCapture,
} from "@/test/quiz-fixtures";

let a: TestWorkspace;
let b: TestWorkspace;
let quizId: string;
let fixture: QuizFixture;
let quiz: PublishedQuiz;

beforeEach(async () => {
  a = await createTestWorkspace("st-a");
  b = await createTestWorkspace("st-b");
  const published = await createPublishedQuiz(a);
  quizId = published.quizId;
  fixture = published.fixture;
  const resolved = await resolvePublishedQuiz(published.slug);
  if (!resolved) throw new Error("fixture");
  quiz = resolved;
});
afterEach(cleanup);

type Traffic = { utm?: { source?: string }; referrer?: string };

async function visit(traffic: Traffic = {}) {
  const sessionId = newSessionId();
  await recordQuizVisit(quiz, { type: "visit", sessionId, ...traffic });
  return sessionId;
}

async function start(sessionId: string, traffic: Traffic = {}) {
  await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id, ...traffic });
}

async function complete(sessionId: string, answerIds: string[]) {
  await ageSubmission(quizId, sessionId);
  const event = publicQuizEventSchema.parse({
    type: "complete",
    sessionId,
    answerIds,
    ...(quiz.version.content.capture.mode === "before_result"
      ? { contact: { email: `st-${uniqueSuffix()}@test.invalid`, consent: false } }
      : {}),
  });
  if (event.type !== "complete") throw new Error("type");
  const outcome = await completeQuizSubmission(quiz, event);
  if (!outcome.ok) throw new Error(`soumission refusée : ${outcome.reason}`);
  return outcome.submissionId;
}

/** Capture différée d'une participation terminée (modes « après le résultat »), 10 s après la fin. */
async function capture(sessionId: string, submissionId: string) {
  await ageCompletion(submissionId, 10);
  const event = publicQuizEventSchema.parse({
    type: "capture",
    sessionId,
    submissionId,
    contact: { email: `st-${uniqueSuffix()}@test.invalid`, consent: false },
  });
  if (event.type !== "capture") throw new Error("type");
  const outcome = await captureQuizSubmission(quiz, event);
  if (!outcome.ok) throw new Error(`capture refusée : ${outcome.reason}`);
}

describe("getQuizStats", () => {
  it("quiz publié sans passage : zéros, période depuis la première publication", async () => {
    const result = await getQuizStats(a.ctx(), { quizId });
    expect(result).toMatchObject({
      success: true,
      data: {
        visits: 0,
        starts: 0,
        completions: 0,
        completionRate: 0,
        captures: 0,
        captureRate: 0,
        byProfile: [],
        traffic: [],
      },
    });
    expect(result.success && result.data.period.from).toBeInstanceOf(Date);
  });

  it("visites, démarrages, terminés, taux, répartition par profil et origine du trafic", async () => {
    const fb = { utm: { source: "facebook" } };
    const insta = { referrer: "https://www.instagram.com/x" };
    const s1 = await visit(fb);
    const s2 = await visit(insta);
    const s3 = await visit();
    await visit(); // visite sans démarrage
    await start(s1, fb);
    await start(s2, insta);
    await start(s3);
    const toA = [fixture.answers[0]?.a, fixture.answers[1]?.a] as string[];
    const toB = [fixture.answers[0]?.b, fixture.answers[1]?.b] as string[];
    await complete(s1, toA);
    await complete(s2, toB);

    // Période explicite : les démarrages ont été reculés (délai anti-robot) avant la date de première publication
    const result = await getQuizStats(a.ctx(), { quizId, from: new Date(Date.now() - 3_600_000) });
    if (!result.success) throw new Error("échec");
    // Capture avant le résultat : chaque terminé est capturé
    expect(result.data).toMatchObject({ visits: 4, starts: 3, completions: 2, captures: 2, captureRate: 1 });
    expect(result.data.completionRate).toBeCloseTo(2 / 3);
    expect(result.data.byProfile).toEqual(
      expect.arrayContaining([
        { profileId: fixture.profileA, name: "Bâtisseuse", count: 1, share: 0.5 },
        { profileId: fixture.profileB, name: "Visionnaire", count: 1, share: 0.5 },
      ]),
    );
    expect(result.data.traffic).toEqual([
      { channel: "direct", label: "Lien direct", visits: 2, completions: 0, captures: 0 },
      { channel: "facebook", label: "Facebook", visits: 1, completions: 1, captures: 1 },
      { channel: "instagram", label: "Instagram", visits: 1, completions: 1, captures: 1 },
    ]);
  });

  it("capture après le résultat : terminés = arrivés au résultat, contacts capturés, taux de capture, colonne capturés", async () => {
    await updateQuizDraft(a.ctx(), {
      quizId,
      content: withCapture(fixture.content, { mode: "after_result_optional" }),
    });
    await publishQuiz(a.ctx(), quizId);
    const republished = await resolvePublishedQuiz(quiz.slug);
    if (!republished) throw new Error("fixture");
    quiz = republished;

    const fb = { utm: { source: "facebook" } };
    const s1 = await visit(fb);
    const s2 = await visit(fb);
    const s3 = await visit();
    await start(s1, fb);
    await start(s2, fb);
    await start(s3);
    const toA = [fixture.answers[0]?.a, fixture.answers[1]?.a] as string[];
    const sub1 = await complete(s1, toA);
    await complete(s2, toA); // « Non merci » : terminé sans contact
    const sub3 = await complete(s3, toA);
    if (!sub1 || !sub3) throw new Error("submissionId attendu");
    await capture(s1, sub1);
    await capture(s3, sub3);

    const result = await getQuizStats(a.ctx(), { quizId, from: new Date(Date.now() - 3_600_000) });
    if (!result.success) throw new Error("échec");
    expect(result.data).toMatchObject({ visits: 3, starts: 3, completions: 3, captures: 2 });
    expect(result.data.captureRate).toBeCloseTo(2 / 3);
    expect(result.data.byProfile).toEqual([{ profileId: fixture.profileA, name: "Bâtisseuse", count: 3, share: 1 }]);
    expect(result.data.traffic).toEqual([
      { channel: "facebook", label: "Facebook", visits: 2, completions: 2, captures: 1 },
      { channel: "direct", label: "Lien direct", visits: 1, completions: 1, captures: 1 },
    ]);

    // Période des capturés sur `captured_at` : une borne haute avant les captures les exclut, pas les terminés
    const [row] = await db
      .select({ capturedAt: quizSubmissions.capturedAt, completedAt: quizSubmissions.completedAt })
      .from(quizSubmissions)
      .where(eq(quizSubmissions.id, sub1));
    const beforeCaptures = new Date((row?.capturedAt?.getTime() ?? 0) - 5000);
    const early = await getQuizStats(a.ctx(), { quizId, from: new Date(Date.now() - 3_600_000), to: beforeCaptures });
    expect(early).toMatchObject({ success: true, data: { completions: 2, captures: 0, captureRate: 0 } });
  });

  it("période : rien avant `from`", async () => {
    const s = await visit();
    await start(s);
    const result = await getQuizStats(a.ctx(), { quizId, from: new Date(Date.now() + 60_000) });
    expect(result).toMatchObject({ success: true, data: { visits: 0, starts: 0 } });
  });

  it("brouillon jamais publié : période sans borne de début", async () => {
    const draft = await createQuiz(a.ctx(), { title: "Brouillon" });
    if (!draft.success) throw new Error("fixture");
    expect(await getQuizStats(a.ctx(), { quizId: draft.data.id })).toMatchObject({
      success: true,
      data: { period: { from: null }, visits: 0 },
    });
  });

  it("isolation : les statistiques d'un quiz de A sont introuvables depuis B", async () => {
    await visit();
    expect(await getQuizStats(b.ctx(), { quizId })).toMatchObject({ success: false, code: "NOT_FOUND" });
  });
});

describe("revue QA : isolation des comptages", () => {
  it("visites et passages sur un quiz de B (même session) ne comptent jamais dans les statistiques de A", async () => {
    const other = await createPublishedQuiz(b);
    const otherQuiz = await resolvePublishedQuiz(other.slug);
    if (!otherQuiz) throw new Error("fixture");
    const sessionId = newSessionId();
    await recordQuizVisit(otherQuiz, { type: "visit", sessionId, utm: { source: "fuite" } });
    await startQuizSubmission(otherQuiz, { type: "start", sessionId, renderedVersionId: otherQuiz.version.id });
    await ageSubmission(other.quizId, sessionId);
    const event = publicQuizEventSchema.parse({
      type: "complete",
      sessionId,
      answerIds: [other.fixture.answers[0]?.a, other.fixture.answers[1]?.a],
      contact: { email: `st-${uniqueSuffix()}@test.invalid`, consent: false },
    });
    if (event.type !== "complete") throw new Error("type");
    expect((await completeQuizSubmission(otherQuiz, event)).ok).toBe(true);

    expect(await getQuizStats(a.ctx(), { quizId, from: new Date(Date.now() - 3_600_000) })).toMatchObject({
      success: true,
      data: { visits: 0, starts: 0, completions: 0, captures: 0, byProfile: [], traffic: [] },
    });
    // Période explicite : le démarrage a été reculé (délai anti-robot) avant la première publication
    const from = new Date(Date.now() - 3_600_000);
    expect(await getQuizStats(b.ctx(), { quizId: other.quizId, from })).toMatchObject({
      success: true,
      data: { visits: 1, starts: 1, completions: 1 },
    });
    // Le quiz de B n'est pas lisible depuis A
    expect(await getQuizStats(a.ctx(), { quizId: other.quizId })).toMatchObject({ success: false, code: "NOT_FOUND" });
  });

  it("un passage juste après la première publication est compté sur la période par défaut", async () => {
    const s = await visit();
    await start(s);
    await complete(s, [fixture.answers[0]?.a as string, fixture.answers[1]?.a as string]);
    expect(await getQuizStats(a.ctx(), { quizId })).toMatchObject({
      success: true,
      data: { visits: 1, completions: 1 },
    });
  });
});
