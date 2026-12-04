// Page publique du quiz (base blm_test) : lecture publiée, visites, démarrages, soumission dans le CRM, versions.
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, contactTags, interactions, quizSubmissions, quizVisits, quizzes, tags } from "@/db/schema";
import { db } from "@/lib/db";
import { type PublicCompleteEvent, publicQuizEventSchema } from "@/server/schemas/public-quiz";
import {
  completeQuizSubmission,
  getPublicQuiz,
  type PublishedQuiz,
  recordQuizVisit,
  resolvePublishedQuiz,
  startQuizSubmission,
} from "@/server/services/public-quiz";
import { archiveQuiz, createQuiz, publishQuiz, unpublishQuiz, updateQuizDraft } from "@/server/services/quizzes";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
import { ageSubmission, createPublishedQuiz, newSessionId, type QuizFixture } from "@/test/quiz-fixtures";

let a: TestWorkspace;
let b: TestWorkspace;
let quizId: string;
let slug: string;
let fixture: QuizFixture;

beforeEach(async () => {
  a = await createTestWorkspace("pa");
  b = await createTestWorkspace("pb");
  ({ quizId, slug, fixture } = await createPublishedQuiz(a, `Talent ${uniqueSuffix()}`));
});
afterEach(cleanup);

async function resolved(): Promise<PublishedQuiz> {
  const quiz = await resolvePublishedQuiz(slug);
  if (!quiz) throw new Error("quiz non publié");
  return quiz;
}

const newEmail = () => `pub-${uniqueSuffix()}@test.invalid`;

const CONTACT_KEYS = new Set(["email", "firstName", "lastName", "phone", "consent", "heardFrom", "extraFields"]);

/** Événement `complete` (mode avant le résultat) : les clés de coordonnées des `overrides` vont dans `contact`. */
function completeEvent(sessionId: string, overrides: Record<string, unknown> = {}): PublicCompleteEvent {
  const contact: Record<string, unknown> = { email: newEmail(), consent: false };
  const rest: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(overrides)) (CONTACT_KEYS.has(key) ? contact : rest)[key] = value;
  const parsed = publicQuizEventSchema.parse({
    type: "complete",
    sessionId,
    answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a],
    contact,
    ...rest,
  });
  if (parsed.type !== "complete") throw new Error("type");
  return parsed;
}

/** Démarre une participation (version affichée = dernière), la vieillit, puis soumet. */
async function pass(overrides: Record<string, unknown> = {}, sessionId = newSessionId()) {
  const quiz = await resolved();
  await startQuizSubmission(quiz, {
    type: "start",
    sessionId,
    renderedVersionId: quiz.version.id,
    utm: { source: "facebook", campaign: "lancement" },
    referrer: "https://l.facebook.com/l.php?u=secret",
  });
  await ageSubmission(quizId, sessionId);
  const event = completeEvent(sessionId, overrides);
  return { outcome: await completeQuizSubmission(quiz, event), event, sessionId };
}

const emailOf = (event: PublicCompleteEvent) => event.contact?.email ?? "";

const contactByEmail = async (ws: TestWorkspace, email: string) =>
  (
    await db
      .select()
      .from(contacts)
      .where(and(eq(contacts.workspaceId, ws.workspaceId), eq(contacts.email, email)))
  )[0];
const activitiesOf = (contactId: string) => db.select().from(interactions).where(eq(interactions.contactId, contactId));

describe("lecture publique", () => {
  it("version publiée et profil de marque seulement, sans profils ni Étiquettes", async () => {
    const view = await getPublicQuiz(slug);
    expect(view).not.toBeNull();
    expect(view?.questions).toHaveLength(2);
    expect(view?.brand).toMatchObject({ color: "bleu", logoUrl: null });
    const json = JSON.stringify(view);
    for (const forbidden of [
      "profileId",
      "profilePoints",
      "points",
      "tagId",
      "Bâtisseuse",
      "Rigueur",
      "Texte A",
      a.workspaceId,
      quizId,
      "resultText",
    ]) {
      expect(json).not.toContain(forbidden);
    }
  });

  it("brouillon, dépublié, archivé, adresse inconnue ou invalide : null (indiscernables)", async () => {
    const draft = await createQuiz(a.ctx(), { title: `Brouillon ${uniqueSuffix()}` });
    if (!draft.success) throw new Error("fixture");
    expect(await getPublicQuiz(draft.data.slug)).toBeNull();
    expect(await getPublicQuiz(`inconnu-${uniqueSuffix()}`)).toBeNull();
    expect(await getPublicQuiz("../../etc")).toBeNull();
    await unpublishQuiz(a.ctx(), quizId);
    expect(await getPublicQuiz(slug)).toBeNull();
    await archiveQuiz(a.ctx(), quizId);
    expect(await getPublicQuiz(slug)).toBeNull();
  });

  it("modification non publiée sans effet sur le lien public jusqu'à republication", async () => {
    await updateQuizDraft(a.ctx(), {
      quizId,
      title: "Nouveau titre",
      content: { ...fixture.content, introduction: "Neuve" },
    });
    expect((await getPublicQuiz(slug))?.introduction).toBe(fixture.content.introduction);
    await publishQuiz(a.ctx(), quizId);
    expect(await getPublicQuiz(slug)).toMatchObject({ introduction: "Neuve", title: "Nouveau titre" });
  });
});

describe("visites et démarrages anonymes", () => {
  it("une visite par session, référent réduit à l'hôte, aucune donnée personnelle", async () => {
    const quiz = await resolved();
    const sessionId = newSessionId();
    const event = { type: "visit" as const, sessionId, referrer: "https://www.instagram.com/p/abc?email=x@y.z" };
    await recordQuizVisit(quiz, event);
    await recordQuizVisit(quiz, event);
    const rows = await db.select().from(quizVisits).where(eq(quizVisits.quizId, quizId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ workspaceId: a.workspaceId, referrerHost: "www.instagram.com" });
  });

  it("démarrage idempotent par session ; après une fin, un nouveau passage crée une participation", async () => {
    const quiz = await resolved();
    const sessionId = newSessionId();
    const start = { type: "start" as const, sessionId, renderedVersionId: quiz.version.id };
    expect(await startQuizSubmission(quiz, start)).toEqual({ versionId: quiz.version.id });
    await startQuizSubmission(quiz, start);
    expect(await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId))).toHaveLength(1);

    await ageSubmission(quizId, sessionId);
    expect((await completeQuizSubmission(quiz, completeEvent(sessionId))).ok).toBe(true);
    await startQuizSubmission(quiz, start);
    expect(await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId))).toHaveLength(2);
  });
});

describe("soumission : nouveau contact", () => {
  it("Prospect, première Étape, origine = le quiz, Étiquette du profil, 3 Activités, participation terminée", async () => {
    await updateQuizDraft(a.ctx(), {
      quizId,
      content: {
        ...fixture.content,
        capture: { ...fixture.content.capture, heardFrom: { enabled: true, options: ["Instagram"], allowOther: true } },
      },
    });
    await publishQuiz(a.ctx(), quizId);
    const { outcome, event, sessionId } = await pass({ firstName: "Awa", heardFrom: "Instagram" });
    expect(outcome).toEqual({
      ok: true,
      submissionId: null,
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
    const [quizRow] = await db.select().from(quizzes).where(eq(quizzes.id, quizId));
    const contact = await contactByEmail(a, emailOf(event));
    expect(contact).toMatchObject({
      type: "prospect",
      firstName: "Awa",
      pipelineStageId: a.stageIds[0],
      sourceId: quizRow?.sourceId,
      consentAt: null,
      consentSource: null,
    });
    if (!contact) return;

    const tagRows = await db.select().from(contactTags).where(eq(contactTags.contactId, contact.id));
    expect(tagRows.map((t) => t.tagId)).toEqual([a.tagIds[0]]);

    const activities = await activitiesOf(contact.id);
    expect(activities.map((x) => x.type).sort()).toEqual(["contact_created", "quiz_completed", "tag_added"]);
    expect(activities.every((x) => x.createdBy === null && x.workspaceId === a.workspaceId)).toBe(true);
    expect(activities.find((x) => x.type === "contact_created")?.metadata).toEqual({ origin: "quiz", quizId });

    const [submission] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId));
    expect(submission).toMatchObject({
      status: "completed",
      profileId: fixture.profileA,
      heardFrom: "Instagram",
      // Réponses figées dans l'ordre des questions ; capture avant le résultat : capturée à l'instant de la fin
      answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a],
    });
    expect(submission?.capturedAt?.getTime()).toBe(submission?.completedAt?.getTime());

    const completed = activities.find((x) => x.type === "quiz_completed");
    expect(completed?.content).toBeNull();
    expect(completed?.metadata).toMatchObject({
      quizId,
      versionNumber: 2,
      submissionId: submission?.id,
      profileId: fixture.profileA,
      profileName: "Bâtisseuse",
      answers: [
        { question: "Question 1", answer: "Réponse A1" },
        { question: "Question 2", answer: "Réponse A2" },
      ],
      profileScores: [
        { profileId: fixture.profileA, profileName: "Bâtisseuse", points: 2 },
        { profileId: fixture.profileB, profileName: "Visionnaire", points: 0 },
      ],
      extraFields: [],
      captureMode: "before_result",
      completedAt: submission?.completedAt?.toISOString(),
      capturedAt: submission?.completedAt?.toISOString(),
      heardFrom: "Instagram",
      utm: { source: "facebook", medium: null, campaign: "lancement", term: null, content: null },
      referrerHost: "l.facebook.com",
      consent: { given: false, at: null, textVersion: 1 },
    });
  });

  it("consentement coché : date, source et version du texte tracées", async () => {
    const { outcome, event } = await pass({ consent: true });
    expect(outcome.ok).toBe(true);
    const contact = await contactByEmail(a, emailOf(event));
    expect(contact?.consentAt).toBeInstanceOf(Date);
    expect(contact?.consentSource).toMatch(/^Quiz : Talent /);
    const completed = (await activitiesOf(contact?.id as string)).find((x) => x.type === "quiz_completed");
    expect(completed?.metadata).toMatchObject({
      consent: { given: true, at: expect.any(String), textVersion: 1, text: fixture.content.capture.consentLabel },
    });
  });

  it("Étiquette du profil supprimée entre-temps : ignorée, la soumission aboutit", async () => {
    await db.delete(tags).where(eq(tags.id, a.tagIds[0] as string));
    const { outcome, event } = await pass();
    expect(outcome.ok).toBe(true);
    const contact = await contactByEmail(a, emailOf(event));
    expect((await activitiesOf(contact?.id as string)).map((x) => x.type).sort()).toEqual([
      "contact_created",
      "quiz_completed",
    ]);
  });
});

describe("soumission : contact existant", () => {
  it("aucun doublon, rien d'écrasé, origine conservée, Étiquette ajoutée, nouvelle Activité à chaque passage", async () => {
    const existing = await insertTestContact(a, {
      stageId: a.stageIds[2],
      values: { firstName: "Bintou", type: "client", sourceId: a.sourceId },
    });
    const first = await pass({ email: existing.email, firstName: "Autre", consent: true });
    expect(first.outcome.ok).toBe(true);
    const second = await pass({ email: existing.email.toUpperCase() });
    expect(second.outcome.ok).toBe(true);

    const rows = await db
      .select()
      .from(contacts)
      .where(and(eq(contacts.workspaceId, a.workspaceId), eq(contacts.email, existing.email)));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      firstName: "Bintou",
      type: "client",
      sourceId: a.sourceId,
      pipelineStageId: a.stageIds[2],
    });
    // Consentement vide : complété (règle de l'upsert)
    expect(rows[0]?.consentAt).toBeInstanceOf(Date);

    const types = (await activitiesOf(existing.id)).map((x) => x.type).sort();
    expect(types).toEqual(["consent_recorded", "quiz_completed", "quiz_completed", "tag_added"]);
  });

  it("le même e-mail dans B n'est pas touché : la soumission sur un quiz de A n'écrit que dans A", async () => {
    const inB = await insertTestContact(b);
    const { outcome } = await pass({ email: inB.email });
    expect(outcome.ok).toBe(true);
    expect(await activitiesOf(inB.id)).toHaveLength(0);
    expect(await db.select().from(contactTags).where(eq(contactTags.contactId, inB.id))).toHaveLength(0);
    expect(await contactByEmail(a, inB.email)).toBeDefined();
    const writtenInB = await db.select().from(interactions).where(eq(interactions.workspaceId, b.workspaceId));
    expect(writtenInB).toHaveLength(0);
  });
});

describe("soumission : refus sans écriture", () => {
  async function expectNothingWritten(email: string) {
    expect(await contactByEmail(a, email)).toBeUndefined();
  }

  it("sans démarrage : NO_SUBMISSION", async () => {
    const quiz = await resolved();
    const event = completeEvent(newSessionId());
    expect(await completeQuizSubmission(quiz, event)).toEqual({ ok: false, reason: "NO_SUBMISSION" });
    await expectNothingWritten(emailOf(event));
  });

  it("trop rapide : BOT", async () => {
    const quiz = await resolved();
    const sessionId = newSessionId();
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
    const event = completeEvent(sessionId);
    expect(await completeQuizSubmission(quiz, event)).toEqual({ ok: false, reason: "BOT" });
    await expectNothingWritten(emailOf(event));
  });

  it("mode avant le résultat sans coordonnées : INVALID, participation non terminée", async () => {
    const quiz = await resolved();
    const sessionId = newSessionId();
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
    await ageSubmission(quizId, sessionId);
    const event = publicQuizEventSchema.parse({
      type: "complete",
      sessionId,
      answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a],
    });
    if (event.type !== "complete") throw new Error("type");
    expect(await completeQuizSubmission(quiz, event)).toEqual({ ok: false, reason: "INVALID" });
    const [submission] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId));
    expect(submission).toMatchObject({ status: "started", answerIds: null, capturedAt: null });
  });

  it("réponse manquante, forgée ou « connu par » hors choix : INVALID", async () => {
    const missing = await pass({ answerIds: [fixture.answers[0]?.a] });
    expect(missing.outcome).toEqual({ ok: false, reason: "INVALID" });
    await expectNothingWritten(emailOf(missing.event));

    const forged = await pass({ answerIds: [fixture.answers[0]?.a, fixture.profileB] });
    expect(forged.outcome).toEqual({ ok: false, reason: "INVALID" });

    // « connu par » désactivé : valeur ignorée ; activé sans « Autre » : valeur hors choix refusée
    await updateQuizDraft(a.ctx(), {
      quizId,
      content: {
        ...fixture.content,
        capture: {
          ...fixture.content.capture,
          heardFrom: { enabled: true, options: ["Instagram"], allowOther: false },
        },
      },
    });
    await publishQuiz(a.ctx(), quizId);
    const outside = await pass({ heardFrom: "Ailleurs" });
    expect(outside.outcome).toEqual({ ok: false, reason: "INVALID" });
  });

  it("score ou profil envoyés par le navigateur : refusés par le schéma strict", () => {
    const base = {
      type: "complete",
      sessionId: newSessionId(),
      answerIds: [fixture.answers[0]?.a],
      contact: { email: newEmail(), consent: false },
    };
    expect(publicQuizEventSchema.safeParse(base).success).toBe(true);
    expect(publicQuizEventSchema.safeParse({ ...base, profileId: fixture.profileB }).success).toBe(false);
    expect(publicQuizEventSchema.safeParse({ ...base, contact: { ...base.contact, points: 3 } }).success).toBe(false);
    // Ancienne forme (coordonnées à plat) : refusée
    expect(
      publicQuizEventSchema.safeParse({ ...base, contact: undefined, email: newEmail(), consent: false }).success,
    ).toBe(false);
    expect(publicQuizEventSchema.safeParse({ ...base, score: 10 }).success).toBe(false);
    expect(publicQuizEventSchema.safeParse({ ...base, workspaceId: b.workspaceId }).success).toBe(false);
    expect(publicQuizEventSchema.safeParse({ ...base, website: "http://spam" }).success).toBe(false);
  });

  it("workspace sans étape : échec générique, rien écrit (atomicité)", async () => {
    const quiz = await resolved();
    const sessionId = newSessionId();
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
    await ageSubmission(quizId, sessionId);
    // Une étape référencée bloquerait la suppression : le workspace de test n'a pas encore de contact
    const { pipelineStages } = await import("@/db/schema");
    await db.delete(pipelineStages).where(eq(pipelineStages.workspaceId, a.workspaceId));
    const event = completeEvent(sessionId);
    expect(await completeQuizSubmission(quiz, event)).toEqual({ ok: false, reason: "INTERNAL" });
    await expectNothingWritten(emailOf(event));
    const [submission] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId));
    expect(submission?.status).toBe("started");
  });
});

describe("participation liée à sa version", () => {
  it("une participation commencée avant une republication se termine sur sa version", async () => {
    const quiz = await resolved();
    const v1 = quiz.version.id;
    const sessionId = newSessionId();
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: v1 });

    // Republication : libellés changés, nouvelles réponses ajoutées à la v2
    const q1 = fixture.content.questions[0];
    if (!q1) throw new Error("fixture");
    await updateQuizDraft(a.ctx(), {
      quizId,
      content: {
        ...fixture.content,
        questions: [{ ...q1, text: "Question 1 modifiée" }, ...fixture.content.questions.slice(1)],
      },
    });
    await publishQuiz(a.ctx(), quizId);
    const republished = await resolved();
    expect(republished.version.id).not.toBe(v1);

    // Reprise : la page affiche la v2, le serveur renvoie le contenu de la v1 (sa version)
    const resumed = await startQuizSubmission(republished, {
      type: "start",
      sessionId,
      renderedVersionId: republished.version.id,
    });
    expect(resumed.versionId).toBe(v1);
    expect(resumed.content?.questions[0]?.text).toBe("Question 1");

    await ageSubmission(quizId, sessionId);
    const event = completeEvent(sessionId);
    expect((await completeQuizSubmission(republished, event)).ok).toBe(true);
    const contact = await contactByEmail(a, emailOf(event));
    const completed = (await activitiesOf(contact?.id as string)).find((x) => x.type === "quiz_completed");
    expect(completed?.metadata).toMatchObject({
      versionId: v1,
      versionNumber: 1,
      answers: [{ question: "Question 1", answer: "Réponse A1" }, expect.anything()],
    });

    // Une nouvelle session démarre sur la v2
    const fresh = await startQuizSubmission(republished, {
      type: "start",
      sessionId: newSessionId(),
      renderedVersionId: republished.version.id,
    });
    expect(fresh).toEqual({ versionId: republished.version.id });
  });
});

describe("revue QA : contact existant et frontière du workspace", () => {
  it("consentement existant ni retiré (case non cochée) ni redaté (case recochée) ; champs vides seulement complétés", async () => {
    const existing = await insertTestContact(a, { values: { lastName: "Diallo" } });
    const givenAt = new Date("2026-01-15T10:00:00.000Z");
    await db
      .update(contacts)
      .set({ consentAt: givenAt, consentSource: "Formulaire papier" })
      .where(eq(contacts.id, existing.id));

    const unchecked = await pass({ email: existing.email, firstName: "Awa", consent: false });
    expect(unchecked.outcome.ok).toBe(true);
    const rechecked = await pass({ email: existing.email, firstName: "Autre", consent: true });
    expect(rechecked.outcome.ok).toBe(true);

    const row = await contactByEmail(a, existing.email);
    expect(row).toMatchObject({
      consentAt: givenAt,
      consentSource: "Formulaire papier",
      lastName: "Diallo",
      // Prénom vide : complété par le premier passage, jamais écrasé par le second
      firstName: "Awa",
    });
    // La preuve de chaque passage reste dans son Activité
    const consents = (await activitiesOf(existing.id))
      .filter((x) => x.type === "quiz_completed")
      .map((x) => (x.metadata as { consent: { given: boolean } }).consent.given)
      .sort();
    expect(consents).toEqual([false, true]);
  });

  it("Étiquettes d'un précédent passage jamais retirées ; un profil différent ajoute la sienne", async () => {
    const existing = await insertTestContact(a);
    // 1er passage : profil A (Étiquette tagIds[0]) ; 2e passage : profil B (Étiquette tagIds[1])
    expect((await pass({ email: existing.email })).outcome.ok).toBe(true);
    const second = await pass({ email: existing.email, answerIds: [fixture.answers[0]?.b, fixture.answers[1]?.b] });
    expect(second.outcome).toMatchObject({ ok: true, result: { title: "Vous êtes Visionnaire" } });

    const linked = await db.select().from(contactTags).where(eq(contactTags.contactId, existing.id));
    expect(linked.map((t) => t.tagId).sort()).toEqual([a.tagIds[0], a.tagIds[1]].sort());
    const types = (await activitiesOf(existing.id)).map((x) => x.type).sort();
    expect(types).toEqual(["quiz_completed", "quiz_completed", "tag_added", "tag_added"]);
  });

  it("réponses d'un quiz d'un autre workspace soumises au quiz de A : INVALID, rien écrit ni dans A ni dans B", async () => {
    const other = await createPublishedQuiz(b);
    const { outcome, event } = await pass({
      answerIds: [other.fixture.answers[0]?.a, other.fixture.answers[1]?.a],
    });
    expect(outcome).toEqual({ ok: false, reason: "INVALID" });
    expect(await contactByEmail(a, emailOf(event))).toBeUndefined();
    expect(await contactByEmail(b, emailOf(event))).toBeUndefined();
  });

  it("une participation d'un quiz ne peut pas être terminée par un autre quiz (même session)", async () => {
    const other = await createPublishedQuiz(b);
    const otherQuiz = await resolvePublishedQuiz(other.slug);
    if (!otherQuiz) throw new Error("fixture");
    const sessionId = newSessionId();
    // Démarrée sur le quiz de A seulement
    const quiz = await resolved();
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
    await ageSubmission(quizId, sessionId);
    const event = publicQuizEventSchema.parse({
      type: "complete",
      sessionId,
      answerIds: [other.fixture.answers[0]?.a, other.fixture.answers[1]?.a],
      contact: { email: newEmail(), consent: false },
    });
    if (event.type !== "complete") throw new Error("type");
    expect(await completeQuizSubmission(otherQuiz, event)).toEqual({ ok: false, reason: "NO_SUBMISSION" });
    expect(await contactByEmail(b, emailOf(event))).toBeUndefined();
    const [submission] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId));
    expect(submission).toMatchObject({ quizId, status: "started" });
  });

  it("horodatages de la base : terminé après le démarrage, première publication avant la visite", async () => {
    const quiz = await resolved();
    const sessionId = newSessionId();
    await recordQuizVisit(quiz, { type: "visit", sessionId });
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
    await ageSubmission(quizId, sessionId, 5);
    expect((await completeQuizSubmission(quiz, completeEvent(sessionId))).ok).toBe(true);
    const [submission] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId));
    const [visitRow] = await db.select().from(quizVisits).where(eq(quizVisits.sessionId, sessionId));
    const [quizRow] = await db.select().from(quizzes).where(eq(quizzes.id, quizId));
    expect(submission?.completedAt?.getTime()).toBeGreaterThanOrEqual(submission?.startedAt.getTime() ?? Infinity);
    expect(quizRow?.firstPublishedAt?.getTime()).toBeLessThanOrEqual(visitRow?.createdAt.getTime() ?? -Infinity);
  });
});

describe("revue QA : dépublier conserve les données", () => {
  it("participations, contact et Activités conservés après dépublication ; le lien revient à la republication", async () => {
    const { outcome, event, sessionId } = await pass();
    expect(outcome.ok).toBe(true);
    expect(await unpublishQuiz(a.ctx(), quizId)).toMatchObject({ success: true });
    expect(await resolvePublishedQuiz(slug)).toBeNull();

    const [submission] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId));
    expect(submission?.status).toBe("completed");
    const contact = await contactByEmail(a, emailOf(event));
    expect(contact).toBeDefined();
    expect((await activitiesOf(contact?.id as string)).some((x) => x.type === "quiz_completed")).toBe(true);

    expect(await publishQuiz(a.ctx(), quizId)).toMatchObject({ success: true, data: { versionCreated: false } });
    expect(await resolvePublishedQuiz(slug)).not.toBeNull();
  });
});
