// Capture avant / après le résultat (ADR 005 §4, spec Phase 2 §7) — base blm_test.
// Fin du quiz sans écriture CRM dans les modes « après », capture différée unique, fenêtre de temps, isolation.
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, contactTags, interactions, quizSubmissions } from "@/db/schema";
import { db } from "@/lib/db";
import type { CaptureContactInput } from "@/lib/quiz-engine";
import { type PublicCaptureEvent, publicQuizEventSchema } from "@/server/schemas/public-quiz";
import type { QuizCapture } from "@/server/schemas/quiz-content";
import {
  captureQuizSubmission,
  completeQuizSubmission,
  type PublishedQuiz,
  resolvePublishedQuiz,
  startQuizSubmission,
} from "@/server/services/public-quiz";
import { publishQuiz, updateQuizDraft } from "@/server/services/quizzes";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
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
let b: TestWorkspace;
let quizId: string;
let slug: string;
let fixture: QuizFixture;
const cityId = randomUUID();
const noteId = randomUUID();

/** Capture « après le résultat », prénom obligatoire, nom et téléphone facultatifs, deux champs complémentaires. */
const AFTER_CAPTURE: Partial<QuizCapture> = {
  mode: "after_result_required",
  fields: { firstName: "required", lastName: "optional", phone: "optional" },
  extraFields: [
    { id: cityId, label: "Ville", required: true, type: "choice", options: ["Dakar", "Lyon"] },
    { id: noteId, label: "Votre défi", required: false, type: "text" },
  ],
  heardFrom: { enabled: true, options: ["Instagram"], allowOther: false },
};

beforeEach(async () => {
  a = await createTestWorkspace("cap-a");
  b = await createTestWorkspace("cap-b");
  ({ quizId, slug, fixture } = await createPublishedQuiz(a, `Talent ${uniqueSuffix()}`, AFTER_CAPTURE));
});
afterEach(cleanup);

async function resolved(target = slug): Promise<PublishedQuiz> {
  const quiz = await resolvePublishedQuiz(target);
  if (!quiz) throw new Error("quiz non publié");
  return quiz;
}

/** Republie le quiz de A avec une autre configuration de capture. */
async function republishWith(capture: Partial<QuizCapture>) {
  await updateQuizDraft(a.ctx(), { quizId, content: withCapture(fixture.content, { ...AFTER_CAPTURE, ...capture }) });
  const published = await publishQuiz(a.ctx(), quizId);
  if (!published.success || published.data.status !== "published") throw new Error("republication");
}

const newEmail = () => `cap-${uniqueSuffix()}@test.invalid`;

/** Passage jusqu'au résultat, sans coordonnées (modes « après »). */
async function finish(quiz: PublishedQuiz, answerIds = [fixture.answers[0]?.a, fixture.answers[1]?.a]) {
  const sessionId = newSessionId();
  await startQuizSubmission(quiz, {
    type: "start",
    sessionId,
    renderedVersionId: quiz.version.id,
    utm: { source: "instagram" },
  });
  await ageSubmission(quiz.quizId, sessionId);
  const event = publicQuizEventSchema.parse({ type: "complete", sessionId, answerIds });
  if (event.type !== "complete") throw new Error("type");
  const outcome = await completeQuizSubmission(quiz, event);
  if (!outcome.ok || !outcome.submissionId) throw new Error(`fin du quiz : ${JSON.stringify(outcome)}`);
  return { sessionId, submissionId: outcome.submissionId, outcome };
}

function captureEvent(sessionId: string, submissionId: string, contact: Partial<CaptureContactInput> = {}) {
  const parsed = publicQuizEventSchema.parse({
    type: "capture",
    sessionId,
    submissionId,
    contact: {
      email: newEmail(),
      firstName: "Awa",
      consent: true,
      extraFields: [{ fieldId: cityId, value: "Dakar" }],
      ...contact,
    },
  });
  if (parsed.type !== "capture") throw new Error("type");
  return parsed as PublicCaptureEvent;
}

/** Fin du quiz puis capture 10 s plus tard (au-delà du délai minimal). */
async function finishAndCapture(quiz: PublishedQuiz, contact: Partial<CaptureContactInput> = {}) {
  const done = await finish(quiz);
  await ageCompletion(done.submissionId, 10);
  const event = captureEvent(done.sessionId, done.submissionId, contact);
  return { ...done, event, captured: await captureQuizSubmission(quiz, event) };
}

const submissionOf = async (id: string) =>
  (await db.select().from(quizSubmissions).where(eq(quizSubmissions.id, id)))[0];
const contactByEmail = async (ws: TestWorkspace, email: string) =>
  (
    await db
      .select()
      .from(contacts)
      .where(and(eq(contacts.workspaceId, ws.workspaceId), eq(contacts.email, email)))
  )[0];
const activitiesOf = (contactId: string) => db.select().from(interactions).where(eq(interactions.contactId, contactId));
const workspaceWrites = async (ws: TestWorkspace) => ({
  contacts: (await db.select().from(contacts).where(eq(contacts.workspaceId, ws.workspaceId))).length,
  activities: (await db.select().from(interactions).where(eq(interactions.workspaceId, ws.workspaceId))).length,
});

describe("fin du quiz quand la capture est après le résultat", () => {
  it("obligatoire : titre et texte seulement, submissionId renvoyé, réponses figées, AUCUNE écriture CRM", async () => {
    const quiz = await resolved();
    const before = await workspaceWrites(a);
    const { submissionId, outcome } = await finish(quiz);
    expect(outcome).toEqual({
      ok: true,
      submissionId,
      enrolled: 0,
      result: { title: "Vous êtes Bâtisseuse", text: "Texte A", score: null, details: null },
    });
    expect(JSON.stringify(outcome)).not.toMatch(/Rigueur|example\.com|Planifiez/);
    expect(await submissionOf(submissionId)).toMatchObject({
      status: "completed",
      profileId: fixture.profileA,
      answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a],
      capturedAt: null,
      heardFrom: null,
    });
    expect(await workspaceWrites(a)).toEqual(before);
  });

  it("facultatif, sans capture : résultat complet, participation terminée sans contact ni Activité", async () => {
    await republishWith({ mode: "after_result_optional" });
    const quiz = await resolved();
    const before = await workspaceWrites(a);
    const { submissionId, outcome } = await finish(quiz);
    expect(outcome).toMatchObject({
      ok: true,
      submissionId,
      result: { title: "Vous êtes Bâtisseuse", details: { strengths: ["Rigueur"], ctaUrl: "https://example.com/rdv" } },
    });
    expect(await submissionOf(submissionId)).toMatchObject({ status: "completed", capturedAt: null });
    expect(await workspaceWrites(a)).toEqual(before);
  });

  it("coordonnées envoyées avec `complete` dans un mode « après » : INVALID, rien écrit", async () => {
    const quiz = await resolved();
    const sessionId = newSessionId();
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
    await ageSubmission(quizId, sessionId);
    const email = newEmail();
    const event = publicQuizEventSchema.parse({
      type: "complete",
      sessionId,
      answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a],
      contact: { email, firstName: "Awa", consent: true, extraFields: [{ fieldId: cityId, value: "Dakar" }] },
    });
    if (event.type !== "complete") throw new Error("type");
    expect(await completeQuizSubmission(quiz, event)).toEqual({ ok: false, reason: "INVALID" });
    expect(await contactByEmail(a, email)).toBeUndefined();
    const [row] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId));
    expect(row?.status).toBe("started");
  });
});

describe("capture différée", () => {
  it("contact, Étiquette, consentement, Activité enrichie reconstruite depuis les réponses figées ; résultat complet", async () => {
    const quiz = await resolved();
    const { submissionId, event, captured } = await finishAndCapture(quiz, {
      lastName: "Diallo",
      phone: "+221 77 000 00 00",
      heardFrom: "Instagram",
      extraFields: [
        { fieldId: noteId, value: "Trouver mes premières clientes" },
        { fieldId: cityId, value: "Dakar" },
      ],
    });
    expect(captured).toEqual({
      ok: true,
      enrolled: 0,
      result: {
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
      },
    });

    const submission = await submissionOf(submissionId);
    expect(submission).toMatchObject({ heardFrom: "Instagram" });
    expect(submission?.capturedAt).toBeInstanceOf(Date);
    // Horloge de la base : capturée APRÈS la fin (10 s plus tôt)
    expect((submission?.capturedAt?.getTime() ?? 0) - (submission?.completedAt?.getTime() ?? 0)).toBeGreaterThan(9000);

    const contact = await contactByEmail(a, event.contact.email);
    expect(contact).toMatchObject({
      type: "prospect",
      firstName: "Awa",
      lastName: "Diallo",
      phone: "+221 77 000 00 00",
      pipelineStageId: a.stageIds[0],
      consentAt: submission?.capturedAt,
    });
    expect(contact?.consentSource).toMatch(/^Quiz : Talent /);
    if (!contact) return;
    const tagRows = await db.select().from(contactTags).where(eq(contactTags.contactId, contact.id));
    expect(tagRows.map((t) => t.tagId)).toEqual([a.tagIds[0]]);

    const activities = await activitiesOf(contact.id);
    expect(activities.map((x) => x.type).sort()).toEqual([
      "consent_recorded",
      "contact_created",
      "quiz_completed",
      "tag_added",
    ]);
    expect(activities.find((x) => x.type === "contact_created")?.metadata).toEqual({ origin: "quiz", quizId });
    const completed = activities.find((x) => x.type === "quiz_completed");
    expect(completed?.metadata).toEqual({
      quizId,
      quizTitle: quiz.version.title,
      versionId: quiz.version.id,
      versionNumber: 1,
      submissionId,
      profileId: fixture.profileA,
      profileName: "Bâtisseuse",
      answers: [
        { question: "Question 1", answer: "Réponse A1" },
        { question: "Question 2", answer: "Réponse A2" },
      ],
      // ADR 006 : un quiz en mode points par profil écrit le mode et un score nul
      scoringMode: "profiles",
      totalScore: null,
      maxScore: null,
      profileScores: [
        { profileId: fixture.profileA, profileName: "Bâtisseuse", points: 2 },
        { profileId: fixture.profileB, profileName: "Visionnaire", points: 0 },
      ],
      // Ordre de définition, libellés tels qu'affichés
      extraFields: [
        { id: cityId, label: "Ville", value: "Dakar" },
        { id: noteId, label: "Votre défi", value: "Trouver mes premières clientes" },
      ],
      captureMode: "after_result_required",
      completedAt: submission?.completedAt?.toISOString(),
      capturedAt: submission?.capturedAt?.toISOString(),
      heardFrom: "Instagram",
      utm: { source: "instagram", medium: null, campaign: null, term: null, content: null },
      referrerHost: null,
      // ADR 007 : canal du passage (utm_source prioritaire sur « connu par »), non déclaré, sans campagne
      channel: "instagram",
      channelDeclared: false,
      campaign: null,
      consent: {
        given: true,
        at: submission?.capturedAt?.toISOString(),
        textVersion: 1,
        text: fixture.content.capture.consentLabel,
      },
    });
    // Prénom, nom, téléphone sur la fiche, jamais dans le metadata
    expect(JSON.stringify(completed?.metadata)).not.toMatch(/Diallo|\+221|cap-/);
  });

  it("facultatif : la capture reste possible après un premier refus (« Non merci » = simple absence d'envoi)", async () => {
    await republishWith({ mode: "after_result_optional" });
    const { captured, event } = await finishAndCapture(await resolved());
    expect(captured.ok).toBe(true);
    expect(await contactByEmail(a, event.contact.email)).toBeDefined();
  });

  it("une seule capture par participation : la seconde est refusée (409), rien de plus n'est écrit", async () => {
    const quiz = await resolved();
    const { sessionId, submissionId, event, captured } = await finishAndCapture(quiz);
    expect(captured.ok).toBe(true);
    const second = captureEvent(sessionId, submissionId, { email: newEmail() });
    expect(await captureQuizSubmission(quiz, second)).toEqual({ ok: false, reason: "NOT_CAPTURABLE" });
    // Même e-mail rejoué : refusé aussi, aucune Activité supplémentaire
    expect(await captureQuizSubmission(quiz, event)).toEqual({ ok: false, reason: "NOT_CAPTURABLE" });
    expect(await contactByEmail(a, second.contact.email)).toBeUndefined();
    const contact = await contactByEmail(a, event.contact.email);
    const types = (await activitiesOf(contact?.id as string)).map((x) => x.type);
    expect(types.filter((type) => type === "quiz_completed")).toHaveLength(1);
  });

  it("deux captures concurrentes de la même participation : une seule aboutit", async () => {
    const quiz = await resolved();
    const done = await finish(quiz);
    await ageCompletion(done.submissionId, 10);
    const results = await Promise.all([
      captureQuizSubmission(quiz, captureEvent(done.sessionId, done.submissionId)),
      captureQuizSubmission(quiz, captureEvent(done.sessionId, done.submissionId)),
    ]);
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect(results.filter((r) => !r.ok)).toEqual([{ ok: false, reason: "NOT_CAPTURABLE" }]);
    const completedActivities = await db
      .select()
      .from(interactions)
      .where(and(eq(interactions.workspaceId, a.workspaceId), eq(interactions.type, "quiz_completed")));
    expect(completedActivities).toHaveLength(1);
  });

  it("autre session, identifiant inconnu, participation non terminée : 409 identique, rien écrit", async () => {
    const quiz = await resolved();
    const done = await finish(quiz);
    await ageCompletion(done.submissionId, 10);
    const before = await workspaceWrites(a);

    const otherSession = captureEvent(newSessionId(), done.submissionId);
    expect(await captureQuizSubmission(quiz, otherSession)).toEqual({ ok: false, reason: "NOT_CAPTURABLE" });
    const unknown = captureEvent(done.sessionId, randomUUID());
    expect(await captureQuizSubmission(quiz, unknown)).toEqual({ ok: false, reason: "NOT_CAPTURABLE" });

    const startedOnly = newSessionId();
    await startQuizSubmission(quiz, { type: "start", sessionId: startedOnly, renderedVersionId: quiz.version.id });
    const [open] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, startedOnly));
    expect(await captureQuizSubmission(quiz, captureEvent(startedOnly, open?.id as string))).toEqual({
      ok: false,
      reason: "NOT_CAPTURABLE",
    });

    expect(await workspaceWrites(a)).toEqual(before);
    // La vraie session peut toujours capturer
    expect((await captureQuizSubmission(quiz, captureEvent(done.sessionId, done.submissionId))).ok).toBe(true);
  });

  it("participation de A capturée via un quiz de B (même session) : 409, rien écrit ni dans A ni dans B", async () => {
    const quizA = await resolved();
    const done = await finish(quizA);
    await ageCompletion(done.submissionId, 10);
    const other = await createPublishedQuiz(b, `Autre ${uniqueSuffix()}`, AFTER_CAPTURE);
    const quizB = await resolved(other.slug);
    const beforeA = await workspaceWrites(a);
    const beforeB = await workspaceWrites(b);

    const forged = captureEvent(done.sessionId, done.submissionId);
    expect(await captureQuizSubmission(quizB, forged)).toEqual({ ok: false, reason: "NOT_CAPTURABLE" });
    expect(await workspaceWrites(a)).toEqual(beforeA);
    expect(await workspaceWrites(b)).toEqual(beforeB);
    expect((await submissionOf(done.submissionId))?.capturedAt).toBeNull();
  });

  it("fenêtre de temps : moins de 2 s -> BOT (400) ; plus de 24 h -> 409 ; entre les deux -> capturée", async () => {
    const quiz = await resolved();
    const done = await finish(quiz);
    // Juste terminée (horloge de la base)
    expect(await captureQuizSubmission(quiz, captureEvent(done.sessionId, done.submissionId))).toEqual({
      ok: false,
      reason: "BOT",
    });
    await ageCompletion(done.submissionId, 24 * 3600 + 60);
    expect(await captureQuizSubmission(quiz, captureEvent(done.sessionId, done.submissionId))).toEqual({
      ok: false,
      reason: "NOT_CAPTURABLE",
    });
    await ageCompletion(done.submissionId, 23 * 3600);
    expect((await captureQuizSubmission(quiz, captureEvent(done.sessionId, done.submissionId))).ok).toBe(true);
  });

  it("coordonnées non conformes à la configuration de la version : INVALID, rien écrit, capture encore possible", async () => {
    const quiz = await resolved();
    const done = await finish(quiz);
    await ageCompletion(done.submissionId, 10);
    const attempts: Partial<CaptureContactInput>[] = [
      { firstName: "" }, // prénom obligatoire
      { extraFields: [] }, // « Ville » obligatoire
      { extraFields: [{ fieldId: cityId, value: "Paris" }] }, // hors liste
      {
        extraFields: [
          { fieldId: cityId, value: "Dakar" },
          { fieldId: randomUUID(), value: "x" },
        ],
      }, // champ inconnu
      { phone: "12" }, // moins de 6 chiffres
      { heardFrom: "Ailleurs" }, // hors choix, « Autre » non permis
    ];
    for (const contact of attempts) {
      const event = captureEvent(done.sessionId, done.submissionId, contact);
      expect(await captureQuizSubmission(quiz, event)).toEqual({ ok: false, reason: "INVALID" });
      expect(await contactByEmail(a, event.contact.email)).toBeUndefined();
    }
    expect((await submissionOf(done.submissionId))?.capturedAt).toBeNull();
    expect((await captureQuizSubmission(quiz, captureEvent(done.sessionId, done.submissionId))).ok).toBe(true);
  });

  it("champ masqué fourni : INVALID ; la configuration lue est celle de LA version de la participation", async () => {
    const quiz = await resolved();
    const done = await finish(quiz);
    await ageCompletion(done.submissionId, 10);
    // Republication : nom désormais masqué et ville supprimée ; la participation reste sur sa version
    await republishWith({ fields: { firstName: "required", lastName: "hidden", phone: "hidden" }, extraFields: [] });
    const republished = await resolved();
    expect(republished.version.id).not.toBe(quiz.version.id);
    const ok = await captureQuizSubmission(
      republished,
      captureEvent(done.sessionId, done.submissionId, { lastName: "Diallo" }),
    );
    expect(ok.ok).toBe(true);

    const next = await finish(republished);
    await ageCompletion(next.submissionId, 10);
    const hidden = captureEvent(next.sessionId, next.submissionId, { lastName: "Diallo", extraFields: [] });
    expect(await captureQuizSubmission(republished, hidden)).toEqual({ ok: false, reason: "INVALID" });
  });

  it("contact existant : prénom, nom et téléphone non vides jamais écrasés ; champs vides complétés", async () => {
    const existing = await insertTestContact(a, {
      stageId: a.stageIds[2],
      values: { firstName: "Bintou", phone: "0600000000", type: "client", sourceId: a.sourceId },
    });
    const { captured } = await finishAndCapture(await resolved(), {
      email: existing.email.toUpperCase(),
      firstName: "Autre",
      lastName: "Diallo",
      phone: "+221 77 111 11 11",
    });
    expect(captured.ok).toBe(true);
    const rows = await db
      .select()
      .from(contacts)
      .where(and(eq(contacts.workspaceId, a.workspaceId), eq(contacts.email, existing.email)));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      firstName: "Bintou",
      lastName: "Diallo",
      phone: "0600000000",
      type: "client",
      sourceId: a.sourceId,
      pipelineStageId: a.stageIds[2],
    });
    const types = (await activitiesOf(existing.id)).map((x) => x.type).sort();
    // + preuve du consentement (porte du texte fermée : statut inchangé, Activité `consent_recorded`)
    expect(types).toEqual(["consent_recorded", "quiz_completed", "tag_added"]);
  });

  it("le même e-mail existant dans B n'est pas touché par une capture sur le quiz de A", async () => {
    const inB = await insertTestContact(b);
    const { captured } = await finishAndCapture(await resolved(), { email: inB.email });
    expect(captured.ok).toBe(true);
    expect(await activitiesOf(inB.id)).toHaveLength(0);
    expect(await contactByEmail(a, inB.email)).toBeDefined();
    expect(await workspaceWrites(b)).toMatchObject({ activities: 0 });
  });

  it("participation capturée avant le résultat : capture différée refusée (déjà capturée)", async () => {
    await republishWith({ mode: "before_result" });
    const quiz = await resolved();
    const sessionId = newSessionId();
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
    await ageSubmission(quizId, sessionId);
    const email = newEmail();
    const event = publicQuizEventSchema.parse({
      type: "complete",
      sessionId,
      answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a],
      contact: { email, firstName: "Awa", consent: false, extraFields: [{ fieldId: cityId, value: "Lyon" }] },
    });
    if (event.type !== "complete") throw new Error("type");
    const completed = await completeQuizSubmission(quiz, event);
    expect(completed).toMatchObject({ ok: true, submissionId: null, result: { details: { strengths: ["Rigueur"] } } });
    const [row] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId));
    if (!row) throw new Error("participation");
    expect(row.capturedAt?.getTime()).toBe(row.completedAt?.getTime());

    // Champs complémentaires dans l'Activité aussi avant le résultat
    const contact = await contactByEmail(a, email);
    const activity = (await activitiesOf(contact?.id as string)).find((x) => x.type === "quiz_completed");
    expect(activity?.metadata).toMatchObject({
      captureMode: "before_result",
      extraFields: [{ id: cityId, label: "Ville", value: "Lyon" }],
    });

    await ageCompletion(row.id, 10);
    expect(await captureQuizSubmission(quiz, captureEvent(sessionId, row.id))).toEqual({
      ok: false,
      reason: "NOT_CAPTURABLE",
    });
  });

  it("schéma strict : ni profil, ni points, ni workspace, ni réponses acceptés dans `capture`", () => {
    const base = {
      type: "capture",
      sessionId: newSessionId(),
      submissionId: randomUUID(),
      contact: { email: newEmail(), consent: false },
    };
    expect(publicQuizEventSchema.safeParse(base).success).toBe(true);
    expect(publicQuizEventSchema.safeParse({ ...base, answerIds: [randomUUID()] }).success).toBe(false);
    expect(publicQuizEventSchema.safeParse({ ...base, profileId: randomUUID() }).success).toBe(false);
    expect(publicQuizEventSchema.safeParse({ ...base, workspaceId: b.workspaceId }).success).toBe(false);
    expect(publicQuizEventSchema.safeParse({ ...base, website: "spam" }).success).toBe(false);
    expect(publicQuizEventSchema.safeParse({ ...base, contact: { consent: false } }).success).toBe(false);
    expect(publicQuizEventSchema.safeParse({ ...base, submissionId: "1" }).success).toBe(false);
    const tooMany = Array.from({ length: 6 }, () => ({ fieldId: randomUUID(), value: "x" }));
    expect(
      publicQuizEventSchema.safeParse({ ...base, contact: { ...base.contact, extraFields: tooMany } }).success,
    ).toBe(false);
  });
});
