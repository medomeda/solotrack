// Inscriptions (ADR 009 §2) : dans la transaction de l'événement, une seule par contact, Séquences actives seulement,
// jamais d'un workspace à l'autre. Base blm_test, aucun réseau.
import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import {
  contacts,
  contactTags,
  emailMessages,
  emailSequenceEnrollments,
  emailSequenceStepVersions,
  tags,
} from "@/db/schema";
import { db } from "@/lib/db";
import { contactFiltersSchema } from "@/server/schemas/contact-filters";
import { type PublicCaptureEvent, publicQuizEventSchema } from "@/server/schemas/public-quiz";
import { withdrawConsentInTx } from "@/server/services/consent";
import { bulkAddTag } from "@/server/services/contact-bulk";
import { addTagToContact, removeTagFromContact } from "@/server/services/contacts";
import { dispatchEmails } from "@/server/services/email-dispatch";
import { pauseSequence } from "@/server/services/email-sequences";
import { getSequenceEngagement, listSequenceStats } from "@/server/services/email-stats";
import {
  captureQuizSubmission,
  completeQuizSubmission,
  type PublishedQuiz,
  resolvePublishedQuiz,
  startQuizSubmission,
} from "@/server/services/public-quiz";
import { FakeTransport, insertGrantedContacts, setupSender } from "@/test/email-fixtures";
import { cleanup, createTestWorkspace, sqlState, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
import { ageCompletion, ageSubmission, createPublishedQuiz, newSessionId } from "@/test/quiz-fixtures";
import {
  activitiesOfType,
  createActiveSequence,
  createDraftSequence,
  DAY_MS,
  enrollmentsOf,
  reviewQuizConsent,
  sequenceMessagesOf,
} from "@/test/sequence-fixtures";

let a: TestWorkspace;
let b: TestWorkspace;
beforeEach(async () => {
  a = await createTestWorkspace("enr-a");
  b = await createTestWorkspace("enr-b");
  await setupSender(a);
  await setupSender(b);
});
afterEach(cleanup);

const chaud = (ws: TestWorkspace) => ws.tagIds[0] as string;

describe("Étiquette ajoutée", () => {
  it("fiche : une inscription et une Activité sequence_entered ; liaison existante ou remise : aucune de plus", async () => {
    const { sequenceId, stepIds } = await createActiveSequence(a);
    const [contactId] = await insertGrantedContacts(a, 1);
    const first = await addTagToContact(a.ctx(), contactId as string, chaud(a));
    expect(first).toMatchObject({ success: true, data: { enrolled: 1 } });
    const again = await addTagToContact(a.ctx(), contactId as string, chaud(a));
    expect(again).toMatchObject({ success: true, data: { enrolled: 0 } });
    await removeTagFromContact(a.ctx(), contactId as string, chaud(a));
    await addTagToContact(a.ctx(), contactId as string, chaud(a));

    const enrollments = await enrollmentsOf(sequenceId);
    expect(enrollments).toHaveLength(1);
    expect(enrollments[0]).toMatchObject({ status: "active", nextStepId: stepIds[0], contactId });
    // Premier e-mail immédiat : échéance = inscription
    expect(enrollments[0]?.nextDueAt?.getTime()).toBe(enrollments[0]?.anchorAt.getTime());
    const entered = await activitiesOfType(a.workspaceId, "sequence_entered");
    expect(entered).toHaveLength(1);
    expect(entered[0]?.metadata).toMatchObject({
      sequenceId,
      enrollmentId: enrollments[0]?.id,
      trigger: "tag_added",
      tagId: chaud(a),
      tagName: "Chaud",
    });
    expect(entered[0]?.createdBy).toBeNull();
  });

  it("Séquence en brouillon ou en pause : personne n'est inscrit", async () => {
    const draft = await createDraftSequence(a);
    const active = await createActiveSequence(a, { trigger: { type: "tag_added", tagId: a.tagIds[1] as string } });
    await pauseSequence(a.ctx(), active.sequenceId);
    const [c1] = await insertGrantedContacts(a, 1);
    await addTagToContact(a.ctx(), c1 as string, chaud(a));
    await addTagToContact(a.ctx(), c1 as string, a.tagIds[1] as string);
    expect(await enrollmentsOf(draft.sequenceId)).toHaveLength(0);
    expect(await enrollmentsOf(active.sequenceId)).toHaveLength(0);
  });

  it("contacts étiquetés AVANT l'activation : jamais inscrits (pas de rattrapage)", async () => {
    const [before] = await insertGrantedContacts(a, 1);
    await addTagToContact(a.ctx(), before as string, chaud(a));
    const { sequenceId } = await createActiveSequence(a);
    await addTagToContact(a.ctx(), before as string, chaud(a));
    expect(await enrollmentsOf(sequenceId)).toHaveLength(0);
  });

  it("action groupée sur 400 contacts : 400 inscriptions, 400 Activités, en une action", async () => {
    const { sequenceId } = await createActiveSequence(a);
    await insertGrantedContacts(a, 400);
    const result = await bulkAddTag(a.ctx(), {
      tagId: chaud(a),
      scope: { kind: "filter", query: contactFiltersSchema.parse({}), expectedCount: 400 },
    });
    expect(result).toMatchObject({ success: true, data: { affected: 400, enrolled: 400 } });
    expect(await enrollmentsOf(sequenceId)).toHaveLength(400);
    expect(await activitiesOfType(a.workspaceId, "sequence_entered")).toHaveLength(400);
  });

  it("deux Séquences sur la même Étiquette : une inscription dans chacune", async () => {
    const s1 = await createActiveSequence(a);
    const s2 = await createActiveSequence(a);
    const [c] = await insertGrantedContacts(a, 1);
    const result = await addTagToContact(a.ctx(), c as string, chaud(a));
    expect(result).toMatchObject({ data: { enrolled: 2 } });
    expect(await enrollmentsOf(s1.sequenceId)).toHaveLength(1);
    expect(await enrollmentsOf(s2.sequenceId)).toHaveLength(1);
  });
});

describe("isolation", () => {
  it("l'Étiquette homonyme d'un autre workspace n'inscrit personne chez lui", async () => {
    const [nameA] = await db
      .select({ name: tags.name })
      .from(tags)
      .where(eq(tags.id, chaud(a)));
    const [nameB] = await db
      .select({ name: tags.name })
      .from(tags)
      .where(eq(tags.id, chaud(b)));
    expect(nameA?.name).toBe(nameB?.name);
    const inB = await createActiveSequence(b);
    const inA = await createActiveSequence(a);
    const [c] = await insertGrantedContacts(a, 1);
    await addTagToContact(a.ctx(), c as string, chaud(a));
    expect(await enrollmentsOf(inB.sequenceId)).toHaveLength(0);
    expect(await enrollmentsOf(inA.sequenceId)).toHaveLength(1);
    expect(await activitiesOfType(b.workspaceId, "sequence_entered")).toHaveLength(0);
  });

  it("la base refuse une inscription mêlant deux workspaces (23503)", async () => {
    const inB = await createActiveSequence(b);
    const [contactA] = await insertGrantedContacts(a, 1);
    const state = await sqlState(() =>
      db.insert(emailSequenceEnrollments).values({
        workspaceId: b.workspaceId,
        sequenceId: inB.sequenceId,
        contactId: contactA as string,
        anchorAt: new Date(),
      }),
    );
    expect(state).toBe("23503");
  });

  it("la base refuse un message ou une version mêlant deux workspaces (23503) ; statistiques de B invisibles pour A", async () => {
    const inB = await createActiveSequence(b);
    const stepOfB = inB.stepIds[0] as string;
    // Message (test) du workspace A rattaché à la Séquence et à l'e-mail de B
    const messageState = await sqlState(() =>
      db.insert(emailMessages).values({
        workspaceId: a.workspaceId,
        sequenceId: inB.sequenceId,
        sequenceStepId: stepOfB,
        kind: "test",
        toEmail: "qa@test.invalid",
        dedupeKey: `test:sequence:${stepOfB}:${uniqueSuffix()}`,
      }),
    );
    expect(messageState).toBe("23503");
    // Version du workspace A d'un e-mail de B
    const versionState = await sqlState(() =>
      db.insert(emailSequenceStepVersions).values({
        workspaceId: a.workspaceId,
        stepId: stepOfB,
        revision: 1,
        subject: "Volée",
        content: { version: 1, firstNameFallback: "", blocks: [] },
      }),
    );
    expect(versionState).toBe("23503");
    expect(await getSequenceEngagement(a.ctx(), inB.sequenceId)).toBeNull();
    expect((await listSequenceStats(a.ctx(), [inB.sequenceId])).get(inB.sequenceId)).toMatchObject({
      enrolledTotal: 0,
      clickRate: null,
    });
  });

  it("une liaison écrite dans un workspace n'inscrit jamais via le workspace d'un autre (appel direct)", async () => {
    const inB = await createActiveSequence(b);
    const [contactA] = await insertGrantedContacts(a, 1);
    // Même si on passait le mauvais workspace, le contact n'y existe pas : aucune inscription
    const { enrollOnTagLinkedInTx } = await import("@/server/services/sequence-enrollment");
    const result = await db.transaction((tx) =>
      enrollOnTagLinkedInTx(tx, b.workspaceId, chaud(b), [contactA as string]),
    );
    expect(result.enrolled).toBe(0);
    expect(await enrollmentsOf(inB.sequenceId)).toHaveLength(0);
  });
});

describe("quiz terminé", () => {
  async function resolved(slug: string): Promise<PublishedQuiz> {
    const quiz = await resolvePublishedQuiz(slug);
    if (!quiz) throw new Error("quiz non publié");
    return quiz;
  }

  it("avant le résultat : Séquence du quiz ET Séquence de l'Étiquette du profil, une inscription chacune", async () => {
    await reviewQuizConsent(a);
    const { quizId, slug, fixture } = await createPublishedQuiz(a, `Talent ${uniqueSuffix()}`);
    const byQuiz = await createActiveSequence(a, { trigger: { type: "quiz_completed", quizId } });
    const byProfileTag = await createActiveSequence(a); // profil A -> Étiquette Chaud
    const quiz = await resolved(slug);
    const sessionId = newSessionId();
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
    await ageSubmission(quizId, sessionId);
    const event = publicQuizEventSchema.parse({
      type: "complete",
      sessionId,
      answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a],
      contact: { email: `q-${uniqueSuffix()}@test.invalid`, consent: true },
    });
    if (event.type !== "complete") throw new Error("type");
    const outcome = await completeQuizSubmission(quiz, event);
    expect(outcome).toMatchObject({ ok: true, enrolled: 2 });
    expect(await enrollmentsOf(byQuiz.sequenceId)).toHaveLength(1);
    expect(await enrollmentsOf(byProfileTag.sequenceId)).toHaveLength(1);
    const entered = await activitiesOfType(a.workspaceId, "sequence_entered");
    expect(entered.map((x) => x.metadata?.trigger).sort()).toEqual(["quiz_completed", "tag_added"]);
    expect(entered.find((x) => x.metadata?.trigger === "quiz_completed")?.metadata).toMatchObject({ quizId });
  });

  /** Quiz terminé (mode « avant le résultat ») par une répondante ; renvoie l'identifiant de son contact. */
  async function finishQuiz(slug: string, quizId: string, answers: (string | undefined)[], consent: boolean) {
    const quiz = await resolved(slug);
    const sessionId = newSessionId();
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
    await ageSubmission(quizId, sessionId);
    const contactEmail = `q-${uniqueSuffix()}@test.invalid`;
    const event = publicQuizEventSchema.parse({
      type: "complete",
      sessionId,
      answerIds: answers,
      contact: { email: contactEmail, consent },
    });
    if (event.type !== "complete") throw new Error("type");
    const outcome = await completeQuizSubmission(quiz, event);
    if (!outcome.ok) throw new Error("fin du quiz");
    const [row] = await db
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.workspaceId, a.workspaceId), eq(contacts.email, contactEmail)));
    if (!row) throw new Error("contact absent");
    return row.id;
  }

  it("critère de fin d'épic : quiz terminé AVEC consentement -> J0, J2, J5 ; la désinscription arrête la suite", async () => {
    await reviewQuizConsent(a);
    const { quizId, slug, fixture } = await createPublishedQuiz(a, `Talent ${uniqueSuffix()}`);
    // Séquence liée à l'Étiquette du profil (profil A -> Chaud) : J0, J2, J5 (attentes 0, 2 et 3 jours)
    const { sequenceId, stepIds } = await createActiveSequence(a, { delays: [0, 2, 3] });
    const contactId = await finishQuiz(slug, quizId, [fixture.answers[0]?.a, fixture.answers[1]?.a], true);
    const [enrollment] = await enrollmentsOf(sequenceId);
    if (!enrollment) throw new Error("inscription absente");
    const t0 = enrollment.anchorAt;
    const transport = new FakeTransport();
    const run = (at: Date) => dispatchEmails({ workspaceId: a.workspaceId, transport, now: () => at });

    expect((await run(t0)).sent).toBe(1); // J0 : premier e-mail
    expect((await run(new Date(t0.getTime() + DAY_MS))).sent).toBe(0); // J1 : rien
    expect((await run(new Date(t0.getTime() + 3 * DAY_MS))).sent).toBe(1); // J2 (9 h passées) : deuxième e-mail
    // Désinscription avant J5 : sortie, le troisième e-mail n'est jamais créé
    await db.transaction((tx) => withdrawConsentInTx(tx, a.workspaceId, contactId, "link"));
    expect((await run(new Date(t0.getTime() + 8 * DAY_MS))).sent).toBe(0);
    const messages = await sequenceMessagesOf(sequenceId);
    expect(messages.map((m) => m.sequenceStepId)).toEqual([stepIds[0], stepIds[1]]);
    expect(await enrollmentsOf(sequenceId)).toMatchObject([{ status: "exited", exitReason: "unsubscribed" }]);
    expect(transport.calls).toHaveLength(2);
  });

  it("quiz terminé SANS consentement : inscrite puis écartée (« consentement inconnu »), aucun message", async () => {
    await reviewQuizConsent(a);
    const { quizId, slug, fixture } = await createPublishedQuiz(a, `Talent ${uniqueSuffix()}`);
    const { sequenceId } = await createActiveSequence(a, { delays: [0, 2, 3] });
    await finishQuiz(slug, quizId, [fixture.answers[0]?.a, fixture.answers[1]?.a], false);
    const [enrollment] = await enrollmentsOf(sequenceId);
    if (!enrollment) throw new Error("inscription absente");
    const transport = new FakeTransport();
    const summary = await dispatchEmails({ workspaceId: a.workspaceId, transport, now: () => enrollment.anchorAt });
    expect(summary.sent).toBe(0);
    expect(transport.calls).toHaveLength(0);
    expect(await sequenceMessagesOf(sequenceId)).toHaveLength(0);
    expect(await enrollmentsOf(sequenceId)).toMatchObject([{ status: "exited", exitReason: "unknown_consent" }]);
  });

  it("après le résultat : l'inscription a lieu à la capture différée, pas à la fin du quiz", async () => {
    const { quizId, slug, fixture } = await createPublishedQuiz(a, `Talent ${uniqueSuffix()}`, {
      mode: "after_result_optional",
    });
    const byQuiz = await createActiveSequence(a, { trigger: { type: "quiz_completed", quizId } });
    const quiz = await resolved(slug);
    const sessionId = newSessionId();
    await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
    await ageSubmission(quizId, sessionId);
    const done = publicQuizEventSchema.parse({
      type: "complete",
      sessionId,
      answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a],
    });
    if (done.type !== "complete") throw new Error("type");
    const completed = await completeQuizSubmission(quiz, done);
    if (!completed.ok || !completed.submissionId) throw new Error("fin");
    expect(completed.enrolled).toBe(0);
    expect(await enrollmentsOf(byQuiz.sequenceId)).toHaveLength(0);

    await ageCompletion(completed.submissionId, 10);
    const capture = publicQuizEventSchema.parse({
      type: "capture",
      sessionId,
      submissionId: completed.submissionId,
      contact: { email: `q-${uniqueSuffix()}@test.invalid`, consent: true },
    }) as PublicCaptureEvent;
    const captured = await captureQuizSubmission(quiz, capture);
    expect(captured).toMatchObject({ ok: true, enrolled: 1 });
    expect(await enrollmentsOf(byQuiz.sequenceId)).toHaveLength(1);
  });
});

describe("unicité en base", () => {
  it("deux inscriptions identiques (workspace, Séquence, contact) sont refusées (23505)", async () => {
    const { sequenceId } = await createActiveSequence(a);
    const [c] = await insertGrantedContacts(a, 1);
    await addTagToContact(a.ctx(), c as string, chaud(a));
    const state = await sqlState(() =>
      db.insert(emailSequenceEnrollments).values({
        workspaceId: a.workspaceId,
        sequenceId,
        contactId: c as string,
        anchorAt: new Date(),
      }),
    );
    expect(state).toBe("23505");
    // La liaison reste unique elle aussi
    const links = await db.execute<{ n: number }>(
      sql`select count(*)::int as n from ${contactTags} where contact_id = ${c as string}::uuid`,
    );
    expect(links.rows[0]?.n).toBe(1);
  });
});
