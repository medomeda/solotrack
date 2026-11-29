// Revue QA de la refonte profils / points / capture (ADR 005) — base blm_test.
// Complète public-quiz-capture.test.ts : version figée face au brouillon, rétrocompatibilité v1 et participations
// d'avant la migration, absence de fuite du résultat détaillé dans les réponses HTTP.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, interactions, quizSubmissions, quizVersions } from "@/db/schema";
import { db } from "@/lib/db";
import { publicQuizEventSchema } from "@/server/schemas/public-quiz";
import type { QuizCapture } from "@/server/schemas/quiz-content";
import {
  captureQuizSubmission,
  completeQuizSubmission,
  type PublishedQuiz,
  resolvePublishedQuiz,
  startQuizSubmission,
} from "@/server/services/public-quiz";
import { getQuizStats } from "@/server/services/quiz-stats";
import { updateQuizDraft } from "@/server/services/quizzes";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
import {
  ageCompletion,
  ageSubmission,
  createPublishedQuiz,
  newSessionId,
  type QuizFixture,
  withCapture,
} from "@/test/quiz-fixtures";

import { randomUUID } from "node:crypto";

let a: TestWorkspace;
let quizId: string;
let slug: string;
let fixture: QuizFixture;
const cityId = randomUUID();

const AFTER: Partial<QuizCapture> = {
  mode: "after_result_required",
  fields: { firstName: "required", lastName: "hidden", phone: "hidden" },
  extraFields: [{ id: cityId, label: "Ville", required: true, type: "choice", options: ["Dakar", "Lyon"] }],
};

beforeEach(async () => {
  a = await createTestWorkspace("qa-cap");
  ({ quizId, slug, fixture } = await createPublishedQuiz(a, `QA ${uniqueSuffix()}`, AFTER));
});
afterEach(cleanup);

async function resolved(): Promise<PublishedQuiz> {
  const quiz = await resolvePublishedQuiz(slug);
  if (!quiz) throw new Error("quiz non publié");
  return quiz;
}

async function finish(quiz: PublishedQuiz, answerIds: string[]) {
  const sessionId = newSessionId();
  await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
  await ageSubmission(quiz.quizId, sessionId);
  const event = publicQuizEventSchema.parse({ type: "complete", sessionId, answerIds });
  if (event.type !== "complete") throw new Error("type");
  const outcome = await completeQuizSubmission(quiz, event);
  if (!outcome.ok || !outcome.submissionId) throw new Error("fin du quiz");
  return { sessionId, submissionId: outcome.submissionId };
}

function captureEvent(sessionId: string, submissionId: string, contact: Record<string, unknown> = {}) {
  const event = publicQuizEventSchema.parse({
    type: "capture",
    sessionId,
    submissionId,
    contact: {
      email: `qa-${uniqueSuffix()}@test.invalid`,
      firstName: "Awa",
      consent: true,
      extraFields: [{ fieldId: cityId, value: "Dakar" }],
      ...contact,
    },
  });
  if (event.type !== "capture") throw new Error("type");
  return event;
}

describe("version figée face au brouillon", () => {
  it("un brouillon modifié mais NON republié ne change ni les champs exigés ni l'écriture de la capture", async () => {
    const quiz = await resolved();
    const done = await finish(quiz, [fixture.answers[0]?.a as string, fixture.answers[1]?.a as string]);
    await ageCompletion(done.submissionId, 10);

    // Brouillon : plus de ville, prénom masqué, mode « avant » ; rien n'est republié
    await updateQuizDraft(a.ctx(), {
      quizId,
      content: withCapture(fixture.content, {
        mode: "before_result",
        fields: { firstName: "hidden", lastName: "hidden", phone: "hidden" },
        extraFields: [],
      }),
    });

    // Config de la version publiée : ville obligatoire -> son absence est refusée
    const missingCity = await captureQuizSubmission(
      await resolved(),
      captureEvent(done.sessionId, done.submissionId, { extraFields: [] }),
    );
    expect(missingCity).toEqual({ ok: false, reason: "INVALID" });
    // Et le prénom, masqué dans le brouillon, reste accepté (obligatoire dans la version)
    const ok = await captureQuizSubmission(await resolved(), captureEvent(done.sessionId, done.submissionId));
    expect(ok.ok).toBe(true);
    const [row] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.id, done.submissionId));
    expect(row?.capturedAt).not.toBeNull();
  });
});

describe("aucune fuite du résultat détaillé en mode obligatoire (réponses de service)", () => {
  it("complete ne renvoie ni listes, ni appel à l'action, ni Étiquette ; capture les renvoie", async () => {
    const quiz = await resolved();
    const sessionId = newSessionId();
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
    await ageSubmission(quiz.quizId, sessionId);
    const event = publicQuizEventSchema.parse({
      type: "complete",
      sessionId,
      answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a],
    });
    if (event.type !== "complete") throw new Error("type");
    const outcome = await completeQuizSubmission(quiz, event);
    const text = JSON.stringify(outcome);
    // Profil A : « Rigueur », « Planifiez », lien de rendez-vous
    expect(text).toContain("Texte A");
    expect(text).not.toMatch(/Rigueur|Planifiez|example\.com|tagId|points/);
    if (!outcome.ok || !outcome.submissionId) throw new Error("complete");
    expect(outcome.result.details).toBeNull();
  });
});

describe("rétrocompatibilité avant la migration 0003", () => {
  /** Version v1 telle qu'enregistrée avant l'ADR 005 : 1 réponse = 1 profil. */
  function v1Of(content: QuizFixture["content"]) {
    return {
      schemaVersion: 1,
      introduction: content.introduction,
      questions: content.questions.map((q) => ({
        id: q.id,
        text: q.text,
        answers: q.answers.map((ans) => ({
          id: ans.id,
          text: ans.text,
          profileId: ans.profilePoints[0]?.profileId ?? null,
        })),
      })),
      profiles: content.profiles.map((p) => ({
        id: p.id,
        name: p.name,
        priority: p.priority,
        resultTitle: p.resultTitle,
        resultText: p.resultText,
        tagId: p.tagId,
        ctaLabel: p.ctaLabel,
        ctaUrl: p.ctaUrl,
      })),
      capture: {
        text: content.capture.text,
        consentLabel: content.capture.consentLabel,
        heardFrom: content.capture.heardFrom,
      },
    };
  }

  it("version publiée en v1 : lue en v2, même profil (majorité et départage), contact et Activité créés", async () => {
    await db
      .update(quizVersions)
      .set({ content: v1Of(fixture.content) })
      .where(eq(quizVersions.quizId, quizId));
    const quiz = await resolved();
    expect(quiz.version.content.schemaVersion).toBe(2);
    expect(quiz.version.content.capture.mode).toBe("before_result");

    const run = async (answerIds: string[]) => {
      const sessionId = newSessionId();
      await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
      await ageSubmission(quiz.quizId, sessionId);
      const email = `v1-${uniqueSuffix()}@test.invalid`;
      const event = publicQuizEventSchema.parse({
        type: "complete",
        sessionId,
        answerIds,
        contact: { email, consent: true },
      });
      if (event.type !== "complete") throw new Error("type");
      return { email, outcome: await completeQuizSubmission(quiz, event) };
    };
    const [qa, qb] = fixture.answers;
    if (!qa || !qb) throw new Error("fixture");
    // Majorité B ; égalité 1-1 : priorité la plus haute (B, priorité 5) l'emporte, comme en v1
    const major = await run([qa.b, qb.b]);
    expect(major.outcome).toMatchObject({ ok: true, result: { title: "Vous êtes Visionnaire" }, submissionId: null });
    const tie = await run([qa.a, qb.b]);
    expect(tie.outcome).toMatchObject({ ok: true, result: { title: "Vous êtes Visionnaire" } });
    const [contact] = await db.select().from(contacts).where(eq(contacts.email, tie.email));
    const acts = await db
      .select()
      .from(interactions)
      .where(eq(interactions.contactId, contact?.id as string));
    expect(acts.map((x) => x.type)).toContain("quiz_completed");
  });

  it("participation terminée avant la migration (answer_ids nul, captured_at = completed_at) : comptée, non capturable", async () => {
    const quiz = await resolved();
    const sessionId = newSessionId();
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
    const [row] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId));
    await db
      .update(quizSubmissions)
      .set({
        status: "completed",
        profileId: fixture.profileA,
        answerIds: null,
        completedAt: new Date(),
        capturedAt: new Date(),
      })
      .where(eq(quizSubmissions.id, row?.id as string));
    await ageCompletion(row?.id as string, 10);

    const stats = await getQuizStats(a.ctx(), { quizId, from: new Date(0) });
    expect(stats.success && stats.data.completions).toBe(1);
    expect(stats.success && stats.data.byProfile[0]?.name).toBe("Bâtisseuse");
    // Déjà capturée : refus générique, aucune écriture
    expect(await captureQuizSubmission(quiz, captureEvent(sessionId, row?.id as string))).toEqual({
      ok: false,
      reason: "NOT_CAPTURABLE",
    });
  });

  it("terminée, non capturée mais sans réponses figées (état impossible) : échec fermé, rien écrit", async () => {
    const quiz = await resolved();
    const sessionId = newSessionId();
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
    const [row] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId));
    await db
      .update(quizSubmissions)
      .set({ status: "completed", profileId: fixture.profileA, answerIds: null, completedAt: new Date() })
      .where(eq(quizSubmissions.id, row?.id as string));
    await ageCompletion(row?.id as string, 10);
    const before = await db.select().from(contacts).where(eq(contacts.workspaceId, a.workspaceId));
    expect(await captureQuizSubmission(quiz, captureEvent(sessionId, row?.id as string))).toEqual({
      ok: false,
      reason: "INTERNAL",
    });
    expect(await db.select().from(contacts).where(eq(contacts.workspaceId, a.workspaceId))).toHaveLength(before.length);
  });
});
