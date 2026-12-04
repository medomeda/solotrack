// Service des Séquences (ADR 009) : CRUD, limites, règles de modification, activation, déclencheur supprimé, cascades,
// sorties (désinscription, plainte, rebond) et statistiques. Base blm_test, faux transport, horloge relative.
import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { EMAIL_SEQUENCES_MAX } from "@/db/constants";
import {
  contacts,
  emailEvents,
  emailMessages,
  emailSequenceEnrollments,
  emailSequenceSteps,
  emailSequences,
  emailSettings,
  interactions,
  organization,
} from "@/db/schema";
import { db } from "@/lib/db";
import { signUnsubscribeToken } from "@/server/email/unsubscribe-token";
import { addTagToContact, deleteContact } from "@/server/services/contacts";
import { dispatchEmails } from "@/server/services/email-dispatch";
import {
  activateSequence,
  addStep,
  createSequence,
  deleteSequence,
  deleteStep,
  getSequence,
  listSequences,
  moveStep,
  pauseSequence,
  renameSequence,
  updateSequenceSettings,
  updateStep,
} from "@/server/services/email-sequences";
import { getCampaignEngagement, getEmailOverviewStats, getSequenceEngagement } from "@/server/services/email-stats";
import { sendTestEmail } from "@/server/services/email-test";
import { applyResendEvent } from "@/server/services/email-webhook";
import { deleteQuiz, getQuizDeletionImpact } from "@/server/services/quizzes";
import { advanceSequences } from "@/server/services/sequence-scheduler";
import { deleteTag, getTagSequenceImpact } from "@/server/services/tags";
import { unsubscribeByToken } from "@/server/services/unsubscribe";
import {
  createReadyCampaign,
  FakeTransport,
  insertGrantedContacts,
  launchWithPreview,
  SAMPLE_CONTENT,
  setupSender,
} from "@/test/email-fixtures";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
import { createPublishedQuiz } from "@/test/quiz-fixtures";
import {
  activitiesOfType,
  createActiveSequence,
  createDraftSequence,
  DAY_MS,
  enrollmentsOf,
  expectedDue,
  sequenceMessagesOf,
  stepsOf,
} from "@/test/sequence-fixtures";

import { randomUUID } from "node:crypto";

let ws: TestWorkspace;
beforeEach(async () => {
  ws = await createTestWorkspace("seqsvc");
  await setupSender(ws);
});
afterEach(cleanup);

const chaud = () => ws.tagIds[0] as string;
const liveSteps = async (sequenceId: string) => (await stepsOf(sequenceId)).filter((s) => s.deletedAt === null);

async function enrollOne(): Promise<string> {
  const [id] = await insertGrantedContacts(ws, 1);
  await addTagToContact(ws.ctx(), id as string, chaud());
  return id as string;
}
async function lastAnchor(sequenceId: string): Promise<Date> {
  const rows = await enrollmentsOf(sequenceId);
  return new Date(Math.max(...rows.map((row) => row.anchorAt.getTime())));
}

describe("création et e-mails", () => {
  it("brouillon avec un premier e-mail vide immédiat ; ajout, déplacement, suppression définitive avant activation", async () => {
    const created = await createSequence(ws.ctx(), "Bienvenue quiz");
    if (!created.success) throw new Error("création");
    const { id, stepId } = created.data;
    expect(await stepsOf(id)).toMatchObject([{ id: stepId, position: 0, delayDays: 0, revision: 1 }]);

    const second = await addStep(ws.ctx(), { sequenceId: id, afterStepId: stepId, delayDays: 2 });
    const head = await addStep(ws.ctx(), { sequenceId: id, afterStepId: null, delayDays: 0 });
    if (!second.success || !head.success) throw new Error("ajout");
    expect((await stepsOf(id)).map((s) => s.id)).toEqual([head.data.id, stepId, second.data.id]);
    expect((await stepsOf(id)).map((s) => s.position)).toEqual([0, 1, 2]);

    await moveStep(ws.ctx(), { sequenceId: id, stepId: second.data.id, direction: "up" });
    expect((await stepsOf(id)).map((s) => s.id)).toEqual([head.data.id, second.data.id, stepId]);

    expect(await deleteStep(ws.ctx(), { sequenceId: id, stepId: head.data.id })).toMatchObject({ success: true });
    const remaining = await stepsOf(id);
    expect(remaining.map((s) => [s.id, s.position])).toEqual([
      [second.data.id, 0],
      [stepId, 1],
    ]);
  });

  it("révision +1 seulement quand l'objet, l'aperçu ou le contenu change", async () => {
    const { sequenceId, stepIds } = await createDraftSequence(ws, { delays: [0] });
    const stepId = stepIds[0] as string;
    const before = (await stepsOf(sequenceId))[0]?.revision ?? 0;
    await updateStep(ws.ctx(), { sequenceId, stepId, delayDays: 4 });
    expect((await stepsOf(sequenceId))[0]).toMatchObject({ revision: before, delayDays: 4 });
    await updateStep(ws.ctx(), { sequenceId, stepId, subject: "E-mail 1 pour {{prenom}}" }); // identique
    expect((await stepsOf(sequenceId))[0]?.revision).toBe(before);
    await updateStep(ws.ctx(), { sequenceId, stepId, previewText: "Aperçu" });
    await updateStep(ws.ctx(), { sequenceId, stepId, content: SAMPLE_CONTENT });
    expect((await stepsOf(sequenceId))[0]?.revision).toBe(before + 2);
  });

  it("limites : 20 e-mails par Séquence, 50 Séquences par workspace", async () => {
    const created = await createSequence(ws.ctx(), "Longue");
    if (!created.success) throw new Error("création");
    let last = created.data.stepId;
    for (let i = 1; i < 20; i += 1) {
      const added = await addStep(ws.ctx(), { sequenceId: created.data.id, afterStepId: last, delayDays: 1 });
      if (!added.success) throw new Error(`ajout ${i}`);
      last = added.data.id;
    }
    expect(await addStep(ws.ctx(), { sequenceId: created.data.id, afterStepId: last, delayDays: 1 })).toMatchObject({
      success: false,
      code: "VALIDATION",
      details: { reason: "step_limit" },
    });

    for (let i = 1; i < EMAIL_SEQUENCES_MAX; i += 1) await createSequence(ws.ctx(), `S${i}`);
    expect(await createSequence(ws.ctx(), "Une de trop")).toMatchObject({
      success: false,
      details: { reason: "sequence_limit" },
    });
  });

  it("réordonner une Séquence déjà activée : reorder_locked", async () => {
    const { sequenceId, stepIds } = await createActiveSequence(ws);
    await pauseSequence(ws.ctx(), sequenceId);
    expect(await moveStep(ws.ctx(), { sequenceId, stepId: stepIds[1] as string, direction: "up" })).toMatchObject({
      success: false,
      details: { reason: "reorder_locked" },
    });
  });
});

describe("Séquence active : non modifiable sauf le nom", () => {
  it("sequence_active partout, sauf renommer", async () => {
    const { sequenceId, stepIds } = await createActiveSequence(ws);
    const stepId = stepIds[0] as string;
    const blocked = { success: false, code: "VALIDATION", details: { reason: "sequence_active" } };
    expect(await updateStep(ws.ctx(), { sequenceId, stepId, subject: "x" })).toMatchObject(blocked);
    expect(await addStep(ws.ctx(), { sequenceId, afterStepId: stepId, delayDays: 1 })).toMatchObject(blocked);
    expect(await deleteStep(ws.ctx(), { sequenceId, stepId })).toMatchObject(blocked);
    expect(await moveStep(ws.ctx(), { sequenceId, stepId, direction: "down" })).toMatchObject(blocked);
    expect(await updateSequenceSettings(ws.ctx(), { sequenceId, sendHour: 10 })).toMatchObject(blocked);
    expect(await renameSequence(ws.ctx(), { sequenceId, name: "Renommée" })).toMatchObject({ success: true });
    expect((await getSequence(ws.ctx(), sequenceId))?.name).toBe("Renommée");
  });
});

describe("modifications en pause appliquées aux inscrits", () => {
  it("e-mail programmé supprimé : message en file annulé (step_removed), inscrits passés au suivant, douce", async () => {
    const { sequenceId, stepIds } = await createActiveSequence(ws, { delays: [0, 2, 3] });
    await enrollOne();
    const t0 = await lastAnchor(sequenceId);
    // Premier e-mail mis en file (pas encore envoyé)
    await advanceSequences({ workspaceId: ws.workspaceId, now: t0, deadline: Date.now() + 10_000 });
    await pauseSequence(ws.ctx(), sequenceId);
    const result = await deleteStep(ws.ctx(), { sequenceId, stepId: stepIds[1] as string });
    expect(result).toMatchObject({ success: true, data: { cancelledMessages: 0 } });
    const [enrollment] = await enrollmentsOf(sequenceId);
    expect(enrollment?.nextStepId).toBe(stepIds[2]);
    expect(enrollment?.nextDueAt?.getTime()).toBe(expectedDue(enrollment?.anchorAt as Date, 3, 9).getTime());
    // Suppression douce (Séquence déjà activée) ; positions recompactées
    const all = await stepsOf(sequenceId);
    expect(all.find((s) => s.id === stepIds[1])?.deletedAt).not.toBeNull();
    expect((await liveSteps(sequenceId)).map((s) => s.position)).toEqual([0, 1]);

    // Le premier e-mail, encore en file, est supprimé à son tour : annulé, jamais envoyé
    const first = await deleteStep(ws.ctx(), { sequenceId, stepId: stepIds[0] as string });
    expect(first).toMatchObject({ success: true, data: { cancelledMessages: 1 } });
    expect((await sequenceMessagesOf(sequenceId))[0]).toMatchObject({
      status: "cancelled",
      skipReason: "step_removed",
    });
    await activateSequence(ws.ctx(), sequenceId);
    const transport = new FakeTransport();
    await dispatchEmails({ workspaceId: ws.workspaceId, transport, now: () => new Date(t0.getTime() + 60_000) });
    expect(transport.calls).toHaveLength(0);
  });

  it("e-mail ajouté : appliqué aux inscrits qui n'ont pas atteint sa place, jamais aux terminés", async () => {
    const { sequenceId, stepIds } = await createActiveSequence(ws, { delays: [0] });
    await enrollOne();
    const t0 = await lastAnchor(sequenceId);
    const transport = new FakeTransport();
    await dispatchEmails({ workspaceId: ws.workspaceId, transport, now: () => t0 });
    expect((await enrollmentsOf(sequenceId))[0]?.status).toBe("completed");
    // Deuxième inscrit : son premier e-mail est en file, puis on ajoute un e-mail à la fin (pendant la pause)
    await enrollOne();
    const t1 = await lastAnchor(sequenceId);
    await advanceSequences({ workspaceId: ws.workspaceId, now: t1, deadline: Date.now() + 10_000 });
    await pauseSequence(ws.ctx(), sequenceId);
    const added = await addStep(ws.ctx(), { sequenceId, afterStepId: stepIds[0] as string, delayDays: 2 });
    if (!added.success) throw new Error("ajout");
    const rows = await enrollmentsOf(sequenceId);
    expect(rows.find((r) => r.status === "completed")?.nextStepId).toBeNull();
    const pending = rows.find((r) => r.status === "active");
    expect(pending?.nextStepId).toBe(added.data.id);
    expect(pending?.nextDueAt?.getTime()).toBe(expectedDue(pending?.anchorAt as Date, 2, 9).getTime());
  });

  it("délai ou heure modifiés : échéances des inscriptions recalculées depuis leur point de départ", async () => {
    const { sequenceId, stepIds } = await createActiveSequence(ws, { delays: [0, 2] });
    await enrollOne();
    const t0 = await lastAnchor(sequenceId);
    await dispatchEmails({ workspaceId: ws.workspaceId, transport: new FakeTransport(), now: () => t0 });
    await pauseSequence(ws.ctx(), sequenceId);
    await updateStep(ws.ctx(), { sequenceId, stepId: stepIds[1] as string, delayDays: 4 });
    let [enrollment] = await enrollmentsOf(sequenceId);
    expect(enrollment?.nextDueAt?.getTime()).toBe(expectedDue(t0, 4, 9).getTime());
    await updateSequenceSettings(ws.ctx(), { sequenceId, sendHour: 18 });
    [enrollment] = await enrollmentsOf(sequenceId);
    expect(enrollment?.nextDueAt?.getTime()).toBe(expectedDue(t0, 4, 18).getTime());
  });
});

describe("activation", () => {
  it("chaque contrôle bloquant ; activation_blocked avec la liste", async () => {
    const created = await createSequence(ws.ctx(), "Vide");
    if (!created.success) throw new Error("création");
    const blocked = await activateSequence(ws.ctx(), created.data.id);
    expect(blocked).toMatchObject({ success: false, code: "VALIDATION", details: { reason: "activation_blocked" } });
    const issues = blocked.success ? [] : (blocked.details?.issues ?? []);
    expect(issues.some((m) => m.includes("déclencheur"))).toBe(true);
    expect(issues.some((m) => m.startsWith("E-mail 1 : l'objet est vide"))).toBe(true);
    expect(issues.some((m) => m.startsWith("E-mail 1 : ajoutez au moins un bloc"))).toBe(true);
  });

  it("emplacements [..] et liens .invalid de chaque e-mail, Expéditeur incomplet, déclencheur supprimé", async () => {
    const { sequenceId, stepIds } = await createDraftSequence(ws, { delays: [0, 2] });
    await updateStep(ws.ctx(), {
      sequenceId,
      stepId: stepIds[1] as string,
      subject: "Votre [offre]",
      content: {
        ...SAMPLE_CONTENT,
        blocks: [{ id: "b", type: "button", label: "Réserver", url: "https://a-remplacer.invalid/rdv" }],
      },
    });
    await db.update(emailSettings).set({ legalAddress: null }).where(eq(emailSettings.workspaceId, ws.workspaceId));
    await deleteTag(ws.ctx(), chaud());
    const result = await activateSequence(ws.ctx(), sequenceId);
    const issues = result.success ? [] : (result.details?.issues ?? []);
    expect(issues).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^E-mail 2 : l'objet contient un emplacement à remplacer/),
        expect.stringMatching(/^E-mail 2 : le bouton « Réserver » pointe vers un lien à remplacer/),
        expect.stringMatching(/Expéditeur est incomplet/),
        expect.stringMatching(/Étiquette du déclencheur a été supprimée/),
      ]),
    );
    expect((await getSequence(ws.ctx(), sequenceId))?.status).toBe("draft");
  });

  it("avertissement non bloquant (texte de consentement du quiz non confirmé), double activation refusée", async () => {
    const { quizId } = await createPublishedQuiz(ws, `Talent ${uniqueSuffix()}`);
    const { sequenceId } = await createDraftSequence(ws, { trigger: { type: "quiz_completed", quizId } });
    const activated = await activateSequence(ws.ctx(), sequenceId);
    expect(activated).toMatchObject({ success: true });
    expect(activated.success && activated.data.warnings.some((w) => w.includes("consentement"))).toBe(true);
    expect(await activateSequence(ws.ctx(), sequenceId)).toMatchObject({
      success: false,
      code: "DUPLICATE",
      details: { reason: "already_active" },
    });
    const detail = await getSequence(ws.ctx(), sequenceId);
    expect(detail).toMatchObject({ status: "active", isEditable: false, isReorderLocked: true });
    expect(detail?.firstActivatedAt).not.toBeNull();
  });

  it("pause : DUPLICATE si déjà en pause, not_active pour un brouillon", async () => {
    const draft = await createDraftSequence(ws);
    expect(await pauseSequence(ws.ctx(), draft.sequenceId)).toMatchObject({ details: { reason: "not_active" } });
    const active = await createActiveSequence(ws);
    expect(await pauseSequence(ws.ctx(), active.sequenceId)).toMatchObject({ success: true });
    expect(await pauseSequence(ws.ctx(), active.sequenceId)).toMatchObject({
      code: "DUPLICATE",
      details: { reason: "already_paused" },
    });
  });
});

describe("déclencheur supprimé", () => {
  it("deleteTag : Séquence en pause trigger_deleted (impact annoncé), inscriptions intactes, rien n'est envoyé", async () => {
    const { sequenceId } = await createActiveSequence(ws);
    await enrollOne();
    expect(await getTagSequenceImpact(ws.ctx(), chaud())).toMatchObject({ data: { pausedSequences: 1 } });
    expect(await deleteTag(ws.ctx(), chaud())).toMatchObject({ success: true, data: { pausedSequences: 1 } });
    const detail = await getSequence(ws.ctx(), sequenceId);
    expect(detail).toMatchObject({
      status: "paused",
      pausedReason: "trigger_deleted",
      triggerLabel: "Étiquette supprimée",
    });
    expect(detail?.activation.blocking.some((i) => i.field === "trigger")).toBe(true);
    expect((await enrollmentsOf(sequenceId))[0]?.status).toBe("active");
    const transport = new FakeTransport();
    const t0 = await lastAnchor(sequenceId);
    await dispatchEmails({ workspaceId: ws.workspaceId, transport, now: () => new Date(t0.getTime() + 60_000) });
    await dispatchEmails({ workspaceId: ws.workspaceId, transport, now: () => new Date(t0.getTime() + 3 * DAY_MS) });
    expect(transport.calls).toHaveLength(0);
    // Réactivation impossible tant qu'un autre déclencheur n'est pas choisi
    expect(await activateSequence(ws.ctx(), sequenceId)).toMatchObject({ details: { reason: "activation_blocked" } });
    await updateSequenceSettings(ws.ctx(), {
      sequenceId,
      trigger: { type: "tag_added", tagId: ws.tagIds[1] as string },
    });
    expect(await activateSequence(ws.ctx(), sequenceId)).toMatchObject({ success: true });
  });

  it("deleteQuiz : même mise en pause, impact du quiz annoncé", async () => {
    const { quizId } = await createPublishedQuiz(ws, `Talent ${uniqueSuffix()}`);
    const { sequenceId } = await createActiveSequence(ws, { trigger: { type: "quiz_completed", quizId } });
    expect(await getQuizDeletionImpact(ws.ctx(), quizId)).toMatchObject({ data: { pausedSequences: 1 } });
    expect(await deleteQuiz(ws.ctx(), quizId)).toMatchObject({ data: { impact: { pausedSequences: 1 } } });
    expect(await getSequence(ws.ctx(), sequenceId)).toMatchObject({
      status: "paused",
      pausedReason: "trigger_deleted",
      triggerLabel: "Quiz supprimé",
    });
  });
});

describe("suppressions en cascade (contrôles du schéma impossibles en shell)", () => {
  it("Séquence avec inscriptions, versions et messages : supprimée ; Activités des contacts conservées", async () => {
    const { sequenceId } = await createActiveSequence(ws, { delays: [0, 2] });
    await enrollOne();
    const t0 = await lastAnchor(sequenceId);
    await dispatchEmails({ workspaceId: ws.workspaceId, transport: new FakeTransport(), now: () => t0 });
    expect(await sequenceMessagesOf(sequenceId)).toHaveLength(1);
    const activitiesBefore = (await activitiesOfType(ws.workspaceId, "email_sent")).length;

    expect(await deleteSequence(ws.ctx(), sequenceId)).toMatchObject({ success: true, data: { activeEnrollments: 1 } });
    expect(await db.select().from(emailSequences).where(eq(emailSequences.id, sequenceId))).toHaveLength(0);
    expect(await enrollmentsOf(sequenceId)).toHaveLength(0);
    expect(await stepsOf(sequenceId)).toHaveLength(0);
    expect(await db.select().from(emailMessages).where(eq(emailMessages.sequenceId, sequenceId))).toHaveLength(0);
    expect(await activitiesOfType(ws.workspaceId, "email_sent")).toHaveLength(activitiesBefore);
    expect(await activitiesOfType(ws.workspaceId, "sequence_entered")).toHaveLength(1);
  });

  it("contact inscrit supprimé : inscription et messages supprimés (droit à l'effacement)", async () => {
    const { sequenceId } = await createActiveSequence(ws, { delays: [0, 2] });
    const contactId = await enrollOne();
    const t0 = await lastAnchor(sequenceId);
    await dispatchEmails({ workspaceId: ws.workspaceId, transport: new FakeTransport(), now: () => t0 });
    expect(await deleteContact(ws.ctx(), contactId)).toMatchObject({ success: true });
    expect(await enrollmentsOf(sequenceId)).toHaveLength(0);
    expect(await sequenceMessagesOf(sequenceId)).toHaveLength(0);
  });

  it("workspace possédant Séquences, inscriptions et messages : supprimé", async () => {
    const { sequenceId } = await createActiveSequence(ws, { delays: [0, 2] });
    await enrollOne();
    const t0 = await lastAnchor(sequenceId);
    await dispatchEmails({ workspaceId: ws.workspaceId, transport: new FakeTransport(), now: () => t0 });
    await db.delete(organization).where(eq(organization.id, ws.workspaceId));
    expect(await db.select().from(emailSequences).where(eq(emailSequences.id, sequenceId))).toHaveLength(0);
    expect(
      await db.select().from(emailSequenceEnrollments).where(eq(emailSequenceEnrollments.sequenceId, sequenceId)),
    ).toHaveLength(0);
    expect(
      await db.select().from(emailSequenceSteps).where(eq(emailSequenceSteps.sequenceId, sequenceId)),
    ).toHaveLength(0);
  });
});

describe("sorties", () => {
  async function sentSequenceMessage() {
    const { sequenceId } = await createActiveSequence(ws, { delays: [0, 2] });
    const contactId = await enrollOne();
    const t0 = await lastAnchor(sequenceId);
    await dispatchEmails({ workspaceId: ws.workspaceId, transport: new FakeTransport(), now: () => t0 });
    const [message] = await sequenceMessagesOf(sequenceId);
    if (!message) throw new Error("message");
    return { sequenceId, contactId, message };
  }

  it("désinscription par le jeton d'un message de Séquence : unsubscribed_at, sortie, une Activité ; seconde : rien", async () => {
    const { sequenceId, contactId, message } = await sentSequenceMessage();
    const token = signUnsubscribeToken({ workspaceId: ws.workspaceId, contactId, messageId: message.id });
    expect(await unsubscribeByToken(token, "link")).toBe("unsubscribed");
    expect((await sequenceMessagesOf(sequenceId))[0]?.unsubscribedAt).not.toBeNull();
    expect((await enrollmentsOf(sequenceId))[0]).toMatchObject({ status: "exited", exitReason: "unsubscribed" });
    const unsub = await activitiesOfType(ws.workspaceId, "email_unsubscribed");
    expect(unsub[0]?.metadata).toMatchObject({ sequenceId, stepId: message.sequenceStepId, messageId: message.id });
    expect(await activitiesOfType(ws.workspaceId, "sequence_exited")).toHaveLength(1);
    expect(await unsubscribeByToken(token, "one_click")).toBe("already_unsubscribed");
    expect(await activitiesOfType(ws.workspaceId, "sequence_exited")).toHaveLength(1);
  });

  it("plainte (webhook) : désinscription et sortie « désinscription »", async () => {
    const { sequenceId, message } = await sentSequenceMessage();
    await db.transaction((tx) =>
      applyResendEvent(tx, `svix_${randomUUID()}`, {
        type: "email.complained",
        data: { email_id: message.providerMessageId as string },
      }),
    );
    expect((await enrollmentsOf(sequenceId))[0]).toMatchObject({ status: "exited", exitReason: "unsubscribed" });
  });

  it("rebond définitif : sortie « adresse injoignable », Activité avec la Séquence et l'e-mail", async () => {
    const { sequenceId, message } = await sentSequenceMessage();
    await db.transaction((tx) =>
      applyResendEvent(tx, `svix_${randomUUID()}`, {
        type: "email.bounced",
        data: { email_id: message.providerMessageId as string, bounce: { type: "Permanent" } },
      }),
    );
    expect((await enrollmentsOf(sequenceId))[0]).toMatchObject({ status: "exited", exitReason: "unreachable" });
    const bounced = await activitiesOfType(ws.workspaceId, "email_bounced");
    expect(bounced[0]?.metadata).toMatchObject({ sequenceId, stepId: message.sequenceStepId, campaignId: null });
    const exited = await activitiesOfType(ws.workspaceId, "sequence_exited");
    expect(exited[0]?.metadata).toMatchObject({ reason: "unreachable" });
  });
});

describe("statistiques", () => {
  it("mêmes définitions que les Campagnes ; vue d'ensemble = Campagnes seulement ; décomptes d'inscrits", async () => {
    // Même jeu d'événements sur un message de Campagne et un message de Séquence
    const { sequenceId, stepIds } = await createActiveSequence(ws, { delays: [0, 2] });
    await enrollOne();
    const t0 = await lastAnchor(sequenceId);
    await dispatchEmails({ workspaceId: ws.workspaceId, transport: new FakeTransport(), now: () => t0 });
    const campaignId = await createReadyCampaign(ws, { mode: "selection" });
    const [campaignContact] = await insertGrantedContacts(ws, 1);
    await db.execute(
      sql`insert into email_campaign_selection (workspace_id, campaign_id, contact_id) values (${ws.workspaceId}::uuid, ${campaignId}::uuid, ${campaignContact as string}::uuid)`,
    );
    await launchWithPreview(ws, campaignId);
    await dispatchEmails({
      workspaceId: ws.workspaceId,
      transport: new FakeTransport(),
      now: () => new Date(Date.now() + 10 * 60_000),
    });
    const messages = await db
      .select()
      .from(emailMessages)
      .where(and(eq(emailMessages.workspaceId, ws.workspaceId), eq(emailMessages.status, "sent")));
    expect(messages).toHaveLength(2);
    for (const message of messages) {
      for (const type of ["email.delivered", "email.clicked", "email.clicked"]) {
        await db.transaction((tx) =>
          applyResendEvent(tx, `svix_${randomUUID()}`, {
            type,
            data: { email_id: message.providerMessageId as string, click: { link: "https://exemple.fr/actu" } },
          }),
        );
      }
    }
    const campaign = await getCampaignEngagement(ws.ctx(), campaignId);
    const sequence = await getSequenceEngagement(ws.ctx(), sequenceId);
    const firstStep = sequence?.steps.find((s) => s.stepId === stepIds[0]);
    const pick = (x: unknown) => {
      const { sent, delivered, uniqueClicks, totalClicks, deliveredRate, clickRate, unsubscribeRate } = x as Record<
        string,
        unknown
      >;
      return { sent, delivered, uniqueClicks, totalClicks, deliveredRate, clickRate, unsubscribeRate };
    };
    expect(pick(firstStep)).toEqual(pick(campaign));
    expect(pick(firstStep)).toMatchObject({ sent: 1, delivered: 1, uniqueClicks: 1, totalClicks: 2, clickRate: 1 });
    // E-mail pas encore envoyé : taux « — » (null)
    expect(sequence?.steps.find((s) => s.stepId === stepIds[1])).toMatchObject({ sent: 0, clickRate: null });
    expect(sequence?.enrollments).toMatchObject({ total: 1, active: 1, completed: 0, exited: 0 });

    const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());
    const far = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(
      new Date(Date.now() + 40 * DAY_MS),
    );
    const overview = await getEmailOverviewStats(ws.ctx(), {
      kind: "perso",
      from: today,
      to: far,
      previousFrom: today,
      previousTo: today,
      hasPrevious: false,
      days: 41,
      granularity: "day",
    });
    expect(overview.totals.sent).toBe(1);
    expect(overview.campaigns.map((c) => c.campaignId)).toEqual([campaignId]);

    const [summary] = await listSequences(ws.ctx());
    expect(summary).toMatchObject({ id: sequenceId, enrolledTotal: 1, enrolledActive: 1, clickRate: 1, stepCount: 2 });
    // Les e-mails de test ne comptent pas, les événements restent liés à leur message
    expect((await db.select().from(emailEvents).where(eq(emailEvents.workspaceId, ws.workspaceId))).length).toBe(6);
    expect(
      (await db.select().from(interactions).where(eq(interactions.workspaceId, ws.workspaceId))).some(
        (x) => x.type === "email_clicked" && x.metadata?.sequenceId === sequenceId,
      ),
    ).toBe(true);
    expect((await db.select().from(contacts).where(eq(contacts.workspaceId, ws.workspaceId))).length).toBe(2);
  });
});

describe("e-mail de test d'un e-mail de Séquence", () => {
  it("message `test` rattaché à la Séquence et à l'e-mail, aucune Activité, hors statistiques", async () => {
    const { sequenceId, stepIds } = await createDraftSequence(ws, { delays: [0] });
    const transport = new FakeTransport();
    const result = await sendTestEmail(ws.ctx(), { sequenceId, stepId: stepIds[0] as string }, { transport });
    expect(result).toMatchObject({ success: true });
    expect(transport.calls[0]?.emails[0]?.subject).toMatch(/^\[TEST\] E-mail 1 pour /);
    const [message] = await db.select().from(emailMessages).where(eq(emailMessages.sequenceId, sequenceId));
    expect(message).toMatchObject({
      kind: "test",
      campaignId: null,
      sequenceStepId: stepIds[0],
      enrollmentId: null,
      contactId: null,
    });
    expect(message?.dedupeKey).toMatch(/^test:sequence:/);
    expect((await getSequenceEngagement(ws.ctx(), sequenceId))?.steps[0]).toMatchObject({ sent: 0 });
    expect(await activitiesOfType(ws.workspaceId, "email_sent")).toHaveLength(0);
    // E-mail d'une autre Séquence ou inconnu : NOT_FOUND
    expect(await sendTestEmail(ws.ctx(), { sequenceId, stepId: randomUUID() }, { transport })).toMatchObject({
      code: "NOT_FOUND",
    });
  });
});
