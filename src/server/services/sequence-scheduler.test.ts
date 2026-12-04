// Ordonnanceur et exécuteur des Séquences (ADR 009 §4-§5), horloge SIMULÉE (injectée, relative à l'inscription : jamais
// de date en dur), faux transport, base blm_test. Aucun réseau.
import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, emailMessages, emailSequenceEnrollments, emailSequenceStepVersions } from "@/db/schema";
import { db } from "@/lib/db";
import type { SendOutcome } from "@/server/email/transport";
import { contactFiltersSchema } from "@/server/schemas/contact-filters";
import { withdrawConsentInTx } from "@/server/services/consent";
import { bulkAddTag } from "@/server/services/contact-bulk";
import { addTagToContact, removeTagFromContact } from "@/server/services/contacts";
import { dispatchEmails } from "@/server/services/email-dispatch";
import { activateSequence, pauseSequence, updateStep } from "@/server/services/email-sequences";
import { advanceSequences } from "@/server/services/sequence-scheduler";
import {
  createReadyCampaign,
  FakeTransport,
  insertGrantedContacts,
  launchWithPreview,
  setupSender,
} from "@/test/email-fixtures";
import { cleanup, createTestWorkspace, type TestWorkspace } from "@/test/helpers";
import {
  activitiesOfType,
  contentWithHeading,
  createActiveSequence,
  DAY_MS,
  enrollmentsOf,
  expectedDue,
  sequenceMessagesOf,
} from "@/test/sequence-fixtures";

let ws: TestWorkspace;
beforeEach(async () => {
  ws = await createTestWorkspace("seq");
  await setupSender(ws);
});
afterEach(cleanup);

const chaud = () => ws.tagIds[0] as string;
const run = (transport: FakeTransport, at: Date, extra: Parameters<typeof dispatchEmails>[0] = {}) =>
  dispatchEmails({ workspaceId: ws.workspaceId, transport, now: () => at, ...extra });

/** Inscrit `count` contacts consentants (ou selon `extra`) par l'ajout de l'Étiquette ; renvoie leurs identifiants. */
async function enroll(count = 1, extra: Parameters<typeof insertGrantedContacts>[2] = {}): Promise<string[]> {
  const ids = await insertGrantedContacts(ws, count, extra);
  for (const id of ids) {
    const result = await addTagToContact(ws.ctx(), id, chaud());
    if (!result.success) throw new Error("étiquette");
  }
  return ids;
}

/** Point de départ le plus tardif (les inscriptions successives sont datées à quelques millisecondes d'écart). */
async function lastAnchor(sequenceId: string): Promise<Date> {
  const rows = await enrollmentsOf(sequenceId);
  return new Date(Math.max(...rows.map((row) => row.anchorAt.getTime())));
}

async function enrollmentOf(sequenceId: string) {
  const [row] = await enrollmentsOf(sequenceId);
  if (!row) throw new Error("inscription absente");
  return row;
}

describe("suite J0 / J2 / J5 à heure fixe", () => {
  it("chaque e-mail part à son échéance, un seul en file à la fois, fin tracée APRÈS le dernier envoi", async () => {
    const { sequenceId, stepIds } = await createActiveSequence(ws, { delays: [0, 2, 3] });
    await enroll();
    const start = await enrollmentOf(sequenceId);
    const t0 = start.anchorAt;
    const transport = new FakeTransport();

    // J0 : immédiat
    let summary = await run(transport, t0);
    expect(summary).toMatchObject({ sent: 1, sequences: { queued: 1 } });
    let enrollment = await enrollmentOf(sequenceId);
    const due2 = expectedDue(t0, 2, 9);
    expect(enrollment).toMatchObject({ status: "active", nextStepId: stepIds[1] });
    expect(enrollment.nextDueAt?.getTime()).toBe(due2.getTime());

    // Juste avant J2 à 9 h : rien
    summary = await run(transport, new Date(due2.getTime() - 60_000));
    expect(summary.sent).toBe(0);

    // J2 9 h : deuxième e-mail ; échéance suivante = J2 + 3 jours à 9 h
    await run(transport, due2);
    enrollment = await enrollmentOf(sequenceId);
    const due5 = expectedDue(due2, 3, 9);
    expect(enrollment.nextDueAt?.getTime()).toBe(due5.getTime());
    expect(due5.getTime()).toBe(expectedDue(t0, 5, 9).getTime());

    // J5 9 h : troisième et dernier, puis fin de parcours dans la même exécution
    summary = await run(transport, due5);
    expect(summary).toMatchObject({ sent: 1, sequences: { completed: 1 } });
    enrollment = await enrollmentOf(sequenceId);
    expect(enrollment).toMatchObject({ status: "completed", nextStepId: null, nextDueAt: null });

    expect(transport.calls.map((c) => c.emails.length)).toEqual([1, 1, 1]);
    expect(transport.calls.map((c) => c.emails[0]?.subject)).toEqual([
      "E-mail 1 pour Awa",
      "E-mail 2 pour Awa",
      "E-mail 3 pour Awa",
    ]);
    const messages = await sequenceMessagesOf(sequenceId);
    expect(messages.map((m) => [m.sequenceStepId, m.status])).toEqual(stepIds.map((id) => [id, "sent"]));
    expect(messages.every((m) => m.dedupeKey === `sequence:${start.id}:${m.sequenceStepId}`)).toBe(true);

    // Activités : email_sent avec Séquence, e-mail, version, objet ; sortie « terminée » après le dernier envoi
    const sent = await activitiesOfType(ws.workspaceId, "email_sent");
    expect(sent).toHaveLength(3);
    expect(sent[0]?.metadata).toMatchObject({
      campaignId: null,
      sequenceId,
      enrollmentId: start.id,
      stepVersionId: expect.any(String),
      subject: expect.stringMatching(/^E-mail \d pour \{\{prenom\}\}$/),
    });
    expect(sent.every((x) => x.content?.startsWith("E-mail "))).toBe(true);
    expect(JSON.stringify(sent.map((x) => x.metadata))).not.toContain("@");
    const exited = await activitiesOfType(ws.workspaceId, "sequence_exited");
    expect(exited).toHaveLength(1);
    expect(exited[0]?.metadata).toMatchObject({ sequenceId, reason: "completed" });
  });

  it("garde d'ordre : l'e-mail suivant attend que le précédent soit parti (plafond atteint)", async () => {
    await setupSender(ws, { daily: 1, monthly: 1000 });
    const { sequenceId } = await createActiveSequence(ws, { delays: [0, 0, 0] });
    await enroll(2);
    const t0 = await lastAnchor(sequenceId);
    const transport = new FakeTransport();
    const summary = await run(transport, t0);
    expect(summary).toMatchObject({ sent: 1, isLimited: true });
    // Un seul message en file par inscription, jamais deux
    const pending = await db.execute<{ n: number }>(sql`
      select max(c)::int as n from (select count(*) as c from ${emailMessages}
      where sequence_id = ${sequenceId}::uuid and status in ('queued', 'sending') group by enrollment_id) x`);
    expect(pending.rows[0]?.n ?? 0).toBeLessThanOrEqual(1);
    expect(await sequenceMessagesOf(sequenceId)).toHaveLength(2);
  });
});

describe("éligibilité revérifiée à chaque e-mail", () => {
  it("sans consentement, premier e-mail immédiat : inscrit puis sorti « consentement inconnu », AUCUN message", async () => {
    const { sequenceId } = await createActiveSequence(ws);
    await enroll(1, { consentStatus: "unknown", consentAt: null, consentSource: null });
    const t0 = (await enrollmentOf(sequenceId)).anchorAt;
    const transport = new FakeTransport();
    const summary = await run(transport, t0);
    expect(summary).toMatchObject({ sent: 0, sequences: { exited: 1, queued: 0 } });
    expect(transport.calls).toHaveLength(0);
    expect(await sequenceMessagesOf(sequenceId)).toHaveLength(0);
    expect(await enrollmentOf(sequenceId)).toMatchObject({ status: "exited", exitReason: "unknown_consent" });
    const exited = await activitiesOfType(ws.workspaceId, "sequence_exited");
    expect(exited[0]?.metadata).toMatchObject({ sequenceId, reason: "unknown_consent" });
    expect(await activitiesOfType(ws.workspaceId, "sequence_entered")).toHaveLength(1);
  });

  it("désinscription au jour 3 : inscription sortie, l'e-mail de J5 n'est jamais créé", async () => {
    const { sequenceId } = await createActiveSequence(ws, { delays: [0, 2, 3] });
    const [contactId] = await enroll();
    const t0 = (await enrollmentOf(sequenceId)).anchorAt;
    const transport = new FakeTransport();
    await run(transport, t0);
    await run(transport, expectedDue(t0, 2, 9));
    expect(transport.calls).toHaveLength(2);

    await db.transaction((tx) => withdrawConsentInTx(tx, ws.workspaceId, contactId as string, "link"));
    expect(await enrollmentOf(sequenceId)).toMatchObject({ status: "exited", exitReason: "unsubscribed" });

    const summary = await run(transport, new Date(t0.getTime() + 10 * DAY_MS));
    expect(summary.sent).toBe(0);
    expect(transport.calls).toHaveLength(2);
    expect(await sequenceMessagesOf(sequenceId)).toHaveLength(2);
    const exited = await activitiesOfType(ws.workspaceId, "sequence_exited");
    expect(exited.map((x) => x.metadata?.reason)).toEqual(["unsubscribed"]);
  });

  it("devenu non éligible pendant que son message est en file : message retiré, inscription sortie", async () => {
    await setupSender(ws, { daily: 1, monthly: 1000 });
    const { sequenceId } = await createActiveSequence(ws);
    const [, second] = await enroll(2);
    const t0 = await lastAnchor(sequenceId);
    await run(new FakeTransport(), t0); // plafond : un seul part, l'autre reste en file
    const queued = (await sequenceMessagesOf(sequenceId)).find((m) => m.status === "queued");
    expect(queued).toBeDefined();
    await db
      .update(contacts)
      .set({ unreachableAt: new Date() })
      .where(eq(contacts.id, queued?.contactId as string));
    await run(new FakeTransport(), new Date(t0.getTime() + DAY_MS));
    const rows = await sequenceMessagesOf(sequenceId);
    expect(rows.find((m) => m.id === queued?.id)).toMatchObject({ status: "skipped", skipReason: "unreachable" });
    const enrollment = (await enrollmentsOf(sequenceId)).find((e) => e.contactId === queued?.contactId);
    expect(enrollment).toMatchObject({ status: "exited", exitReason: "unreachable" });
    expect(second).toBeDefined();
  });
});

describe("pause et reprise", () => {
  it("pause : rien n'est mis en file ni envoyé ; reprise après 3 jours : un seul e-mail par inscription, aucune rafale", async () => {
    const { sequenceId } = await createActiveSequence(ws, { delays: [0, 1, 1] });
    await enroll(3);
    const t0 = await lastAnchor(sequenceId);
    const transport = new FakeTransport();
    await run(transport, t0);
    expect(transport.recipients).toHaveLength(3);

    await pauseSequence(ws.ctx(), sequenceId);
    for (const day of [1, 2, 3]) {
      const summary = await run(transport, new Date(t0.getTime() + day * DAY_MS));
      expect(summary).toMatchObject({ sent: 0, sequences: { queued: 0 } });
    }
    // Pendant la pause, les événements sont perdus : un nouveau contact étiqueté n'est pas inscrit
    const [late] = await insertGrantedContacts(ws, 1);
    await addTagToContact(ws.ctx(), late as string, chaud());
    expect(await enrollmentsOf(sequenceId)).toHaveLength(3);

    expect(await activateSequence(ws.ctx(), sequenceId)).toMatchObject({ success: true });
    const resume = new Date(t0.getTime() + 3 * DAY_MS + 3_600_000);
    const summary = await run(transport, resume);
    // Deux e-mails en retard (J1, J2) : un seul par inscription
    expect(summary).toMatchObject({ sent: 3, sequences: { queued: 3 } });
    const enrollments = await enrollmentsOf(sequenceId);
    expect(enrollments.every((e) => e.nextDueAt?.getTime() === expectedDue(resume, 1, 9).getTime())).toBe(true);
    expect(await run(transport, resume)).toMatchObject({ sent: 0 });
  });

  it("pause de 10 jours : l'e-mail en retard est abandonné (too_late) et le suivant re-cadencé depuis la reprise", async () => {
    const { sequenceId, stepIds } = await createActiveSequence(ws, { delays: [0, 2, 3] });
    await enroll();
    const t0 = (await enrollmentOf(sequenceId)).anchorAt;
    const transport = new FakeTransport();
    await run(transport, t0);
    await pauseSequence(ws.ctx(), sequenceId);
    await activateSequence(ws.ctx(), sequenceId);
    const resume = new Date(t0.getTime() + 12 * DAY_MS);
    const summary = await run(transport, resume);
    expect(summary).toMatchObject({ sent: 0, sequences: { abandoned: 1 } });
    const messages = await sequenceMessagesOf(sequenceId);
    expect(messages.find((m) => m.sequenceStepId === stepIds[1])).toMatchObject({
      status: "skipped",
      skipReason: "too_late",
    });
    const enrollment = await enrollmentOf(sequenceId);
    expect(enrollment.nextStepId).toBe(stepIds[2]);
    expect(enrollment.nextDueAt?.getTime()).toBe(expectedDue(resume, 3, 9).getTime());
    await run(transport, expectedDue(resume, 3, 9));
    expect(transport.calls).toHaveLength(2);
    expect(await enrollmentOf(sequenceId)).toMatchObject({ status: "completed" });
  });

  it("message en file depuis plus de 7 jours : abandonné à la réclamation, emplacement rendu, suite re-cadencée", async () => {
    const { sequenceId, stepIds } = await createActiveSequence(ws, { delays: [0, 2] });
    await enroll();
    const t0 = (await enrollmentOf(sequenceId)).anchorAt;
    // Ordonnanceur seul : le message est mis en file mais l'exécuteur ne passe pas (Expéditeur, cron en panne…)
    await advanceSequences({ workspaceId: ws.workspaceId, now: t0, deadline: Date.now() + 10_000 });
    const later = new Date(t0.getTime() + 8 * DAY_MS);
    const transport = new FakeTransport();
    const summary = await run(transport, later);
    expect(transport.calls).toHaveLength(0);
    expect(summary.skipped).toBe(1);
    const [first] = await sequenceMessagesOf(sequenceId);
    expect(first).toMatchObject({ sequenceStepId: stepIds[0], status: "skipped", skipReason: "too_late" });
    const enrollment = await enrollmentOf(sequenceId);
    expect(enrollment.nextStepId).toBe(stepIds[1]);
    expect(enrollment.nextDueAt?.getTime()).toBe(expectedDue(later, 2, 9).getTime());
  });
});

describe("plafond partagé, priorité, idempotence", () => {
  it("400 inscriptions par action groupée : étalées par le plafond (150 par jour), chacune servie une fois", async () => {
    await setupSender(ws, { daily: 150, monthly: 10_000 });
    const { sequenceId } = await createActiveSequence(ws, { delays: [0] });
    await insertGrantedContacts(ws, 400);
    await bulkAddTag(ws.ctx(), {
      tagId: chaud(),
      scope: { kind: "filter", query: contactFiltersSchema.parse({}), expectedCount: 400 },
    });
    const t0 = await lastAnchor(sequenceId);
    const transport = new FakeTransport();
    expect((await run(transport, t0)).sent).toBe(150);
    expect((await run(transport, new Date(t0.getTime() + DAY_MS))).sent).toBe(150);
    expect((await run(transport, new Date(t0.getTime() + 2 * DAY_MS))).sent).toBe(100);
    expect(new Set(transport.recipients).size).toBe(400);
    expect(transport.recipients).toHaveLength(400);
    expect((await enrollmentsOf(sequenceId)).every((e) => e.status === "completed")).toBe(true);
  });

  it("Séquences servies avant une Campagne en cours d'envoi sous plafond", async () => {
    await setupSender(ws, { daily: 50, monthly: 10_000 });
    await insertGrantedContacts(ws, 100, { firstName: "Campagne" });
    const campaignId = await createReadyCampaign(ws);
    await launchWithPreview(ws, campaignId);
    const { sequenceId } = await createActiveSequence(ws, { delays: [0] });
    await enroll(30);
    // +10 min : couvre la dérive d'horloge du conteneur (messages de Campagne datés par now() de la base)
    const at = new Date(Date.now() + 10 * 60_000);
    const transport = new FakeTransport();
    expect((await run(transport, at)).sent).toBe(50);
    const sequenceSent = (await sequenceMessagesOf(sequenceId)).filter((m) => m.status === "sent");
    expect(sequenceSent).toHaveLength(30);
    const campaignSent = await db
      .select()
      .from(emailMessages)
      .where(and(eq(emailMessages.campaignId, campaignId), eq(emailMessages.status, "sent")));
    expect(campaignSent).toHaveLength(20);
  });

  it("deux exécutions simultanées : aucune inscription traitée deux fois, aucun doublon", async () => {
    const { sequenceId } = await createActiveSequence(ws, { delays: [0, 1] });
    await enroll(60);
    const t0 = await lastAnchor(sequenceId);
    const transport = new FakeTransport();
    await Promise.all([run(transport, t0), run(transport, t0), run(transport, t0)]);
    expect(transport.recipients).toHaveLength(60);
    expect(new Set(transport.recipients).size).toBe(60);
    expect(await sequenceMessagesOf(sequenceId)).toHaveLength(60);
  });

  it("interruption entre l'ordonnanceur et l'envoi : reprise sans doublon ni e-mail sauté", async () => {
    const { sequenceId, stepIds } = await createActiveSequence(ws, { delays: [0, 2] });
    await enroll(5);
    const t0 = await lastAnchor(sequenceId);
    // Exécution interrompue juste après l'étape 0 : messages en file, inscriptions avancées, rien d'envoyé
    const first = await advanceSequences({ workspaceId: ws.workspaceId, now: t0, deadline: Date.now() + 10_000 });
    expect(first.queued).toBe(5);
    // Rejeu de l'étape 0 au même instant : la garde d'ordre et la clé d'idempotence n'ajoutent rien
    const replay = await advanceSequences({ workspaceId: ws.workspaceId, now: t0, deadline: Date.now() + 10_000 });
    expect(replay).toMatchObject({ queued: 0, exited: 0, abandoned: 0 });
    const transport = new FakeTransport();
    await run(transport, t0);
    await run(transport, t0);
    expect(transport.recipients).toHaveLength(5);
    const messages = await sequenceMessagesOf(sequenceId);
    expect(messages).toHaveLength(5);
    expect(messages.every((m) => m.sequenceStepId === stepIds[0] && m.status === "sent")).toBe(true);
    for (const enrollment of await enrollmentsOf(sequenceId)) expect(enrollment.nextStepId).toBe(stepIds[1]);
  });

  it("journaux email.sequence.* et de l'exécuteur : identifiants et compteurs seulement (ni adresse ni objet)", async () => {
    const lines: string[] = [];
    const original = process.stdout.write.bind(process.stdout);
    process.stdout.write = ((chunk: string | Uint8Array, ...rest: unknown[]) => {
      lines.push(String(chunk));
      return (original as (c: string | Uint8Array, ...r: unknown[]) => boolean)(chunk, ...rest);
    }) as typeof process.stdout.write;
    try {
      const { sequenceId } = await createActiveSequence(ws, { delays: [0, 1] });
      const ids = await enroll(2);
      await enroll(1, { consentStatus: "unknown", consentAt: null, consentSource: null });
      const t0 = await lastAnchor(sequenceId);
      const transport = new FakeTransport();
      await run(transport, t0);
      await run(transport, new Date(t0.getTime() + 2 * DAY_MS));
      expect(transport.recipients.length).toBeGreaterThan(0);
      expect(ids).toHaveLength(2);
    } finally {
      process.stdout.write = original;
    }
    const sequenceLines = lines.filter((line) => line.includes('"email.sequence.'));
    expect(sequenceLines.length).toBeGreaterThan(0);
    for (const line of lines.filter((l) => l.includes('"email.'))) {
      expect(line).not.toMatch(/@test\.invalid/);
      expect(line).not.toMatch(/E-mail \d pour/);
    }
  });

  it("Étiquette retirée puis remise : toujours une seule inscription, un seul envoi", async () => {
    const { sequenceId } = await createActiveSequence(ws, { delays: [0] });
    const [c] = await enroll();
    const t0 = (await enrollmentOf(sequenceId)).anchorAt;
    const transport = new FakeTransport();
    await run(transport, t0);
    await removeTagFromContact(ws.ctx(), c as string, chaud());
    await addTagToContact(ws.ctx(), c as string, chaud());
    await run(transport, new Date(t0.getTime() + DAY_MS));
    expect(await enrollmentsOf(sequenceId)).toHaveLength(1);
    expect(transport.recipients).toHaveLength(1);
  });
});

describe("versions du contenu", () => {
  it("version figée à la première réclamation ; contenu modifié : le second inscrit reçoit la nouvelle révision", async () => {
    const { sequenceId, stepIds } = await createActiveSequence(ws, { delays: [0] });
    await enroll(1);
    const t0 = (await enrollmentOf(sequenceId)).anchorAt;
    const transport = new FakeTransport();
    await run(transport, t0);

    await pauseSequence(ws.ctx(), sequenceId);
    const updated = await updateStep(ws.ctx(), {
      sequenceId,
      stepId: stepIds[0] as string,
      subject: "Nouvel objet {{prenom}}",
      content: contentWithHeading("Version 2"),
    });
    expect(updated.success).toBe(true);
    await activateSequence(ws.ctx(), sequenceId);
    await enroll(1);
    await run(transport, new Date(t0.getTime() + 60_000));

    const versions = await db
      .select()
      .from(emailSequenceStepVersions)
      .where(eq(emailSequenceStepVersions.stepId, stepIds[0] as string));
    // Deux révisions consécutives, une version chacune
    const revisions = versions.map((v) => v.revision).sort((x, y) => x - y);
    expect(revisions).toHaveLength(2);
    expect((revisions[1] ?? 0) - (revisions[0] ?? 0)).toBe(1);
    const messages = await sequenceMessagesOf(sequenceId);
    expect(new Set(messages.map((m) => m.sequenceStepVersionId)).size).toBe(2);
    expect(transport.calls.map((c) => c.emails[0]?.subject)).toEqual(["E-mail 1 pour Awa", "Nouvel objet Awa"]);
    // L'e-mail déjà envoyé garde sa version (historique lisible)
    const firstVersion = versions.find((v) => v.id === messages[0]?.sequenceStepVersionId);
    expect(firstVersion?.subject).toBe("E-mail 1 pour {{prenom}}");
  });

  it("réessai : même lot, même clé d'idempotence, même contenu, même si l'e-mail a été modifié entre-temps", async () => {
    const { sequenceId, stepIds } = await createActiveSequence(ws, { delays: [0] });
    await enroll(1);
    const t0 = (await enrollmentOf(sequenceId)).anchorAt;
    let calls = 0;
    const transport: FakeTransport = new FakeTransport((call): SendOutcome[] => {
      calls += 1;
      return calls === 1
        ? call.emails.map(() => ({ status: "retryable", code: "rate_limited" }))
        : call.emails.map(() => transport.accept());
    });
    await run(transport, t0);
    const [queued] = await sequenceMessagesOf(sequenceId);
    expect(queued).toMatchObject({ status: "queued", sequenceStepVersionId: expect.any(String) });

    await pauseSequence(ws.ctx(), sequenceId);
    await updateStep(ws.ctx(), { sequenceId, stepId: stepIds[0] as string, subject: "Changé {{prenom}}" });
    await activateSequence(ws.ctx(), sequenceId);
    await run(transport, new Date(t0.getTime() + 3 * 60_000));
    expect(transport.calls).toHaveLength(2);
    expect(transport.calls[0]?.key).toBe(transport.calls[1]?.key);
    expect(transport.calls[1]?.emails[0]?.subject).toBe(transport.calls[0]?.emails[0]?.subject);
    expect(transport.calls[1]?.emails[0]?.html).toBe(transport.calls[0]?.emails[0]?.html);
    const [sent] = await sequenceMessagesOf(sequenceId);
    expect(sent).toMatchObject({ status: "sent", sequenceStepVersionId: queued?.sequenceStepVersionId });
  });
});

describe("une Séquence en pause ne réclame rien de la file", () => {
  it("message déjà en file : attend la reprise", async () => {
    const { sequenceId } = await createActiveSequence(ws, { delays: [0] });
    await enroll();
    const t0 = (await enrollmentOf(sequenceId)).anchorAt;
    await advanceSequences({ workspaceId: ws.workspaceId, now: t0, deadline: Date.now() + 10_000 });
    await pauseSequence(ws.ctx(), sequenceId);
    const transport = new FakeTransport();
    await run(transport, new Date(t0.getTime() + 60_000));
    expect(transport.calls).toHaveLength(0);
    expect((await sequenceMessagesOf(sequenceId))[0]?.status).toBe("queued");
    await activateSequence(ws.ctx(), sequenceId);
    await run(transport, new Date(t0.getTime() + 120_000));
    expect(transport.calls).toHaveLength(1);
    const [enrollment] = await db
      .select()
      .from(emailSequenceEnrollments)
      .where(eq(emailSequenceEnrollments.sequenceId, sequenceId));
    expect(enrollment?.status).toBe("completed");
  });
});
