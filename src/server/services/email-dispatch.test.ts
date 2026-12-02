// File d'envoi (base blm_test, faux transport, aucun réseau) : lots, unicité, reprise, réessais, plafonds, éligibilité.
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, emailMessages, emailUsage, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import type { SendOutcome } from "@/server/email/transport";
import { SimulatedTransport } from "@/server/email/transport-simulated";
import { withdrawConsentInTx } from "@/server/services/consent";
import { getCampaign } from "@/server/services/email-campaigns";
import { dispatchEmails, STUCK_AFTER_MS } from "@/server/services/email-dispatch";
import {
  createReadyCampaign,
  FakeTransport,
  insertGrantedContacts,
  launchWithPreview,
  setupSender,
} from "@/test/email-fixtures";
import { cleanup, createTestWorkspace, type TestWorkspace } from "@/test/helpers";

let ws: TestWorkspace;
beforeEach(async () => {
  ws = await createTestWorkspace("disp");
  await setupSender(ws);
});
afterEach(cleanup);

const messagesOf = (campaignId: string) =>
  db.select().from(emailMessages).where(eq(emailMessages.campaignId, campaignId));
const run = (transport: FakeTransport, extra: Parameters<typeof dispatchEmails>[0] = {}) =>
  dispatchEmails({ workspaceId: ws.workspaceId, transport, ...extra });
// Dates relatives, jamais en dur (une date fixe finit par passer : les messages sont créés avec le now() de la base).
// Ancre = le 15 du mois PROCHAIN à 10 h UTC : toujours dans le futur, et les jours 0 à 2 restent dans le même mois (plafond mensuel).
const ANCHOR_MS = (() => {
  const now = new Date();
  return Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 15, 10);
})();
const day = (offsetDays: number) => () => new Date(ANCHOR_MS + offsetDays * 86_400_000);
/** Le 5 du mois qui suit celui de l'ancre : le plafond mensuel est remis à zéro. */
const dayOfFollowingMonth = () => {
  const anchor = new Date(ANCHOR_MS);
  return new Date(Date.UTC(anchor.getUTCFullYear(), anchor.getUTCMonth() + 1, 5, 10));
};
const accepted = (): SendOutcome => ({
  status: "accepted",
  providerId: `re_${Math.random().toString(36).slice(2)}`,
  transport: "resend",
});

async function launched(count: number) {
  await insertGrantedContacts(ws, count);
  const campaignId = await createReadyCampaign(ws);
  await launchWithPreview(ws, campaignId);
  return campaignId;
}

describe("lots et unicité", () => {
  it("250 destinataires : 3 lots (100, 100, 50), chacun servi UNE fois, même si on relance", async () => {
    const campaignId = await launched(250);
    const transport = new FakeTransport();
    const summary = await run(transport);
    expect(transport.calls.map((c) => c.emails.length)).toEqual([100, 100, 50]);
    expect(summary).toMatchObject({ sent: 250, batches: 3, completedCampaigns: 1, failed: 0 });
    const again = await run(transport);
    expect(again.sent).toBe(0);
    expect(transport.calls).toHaveLength(3);
    expect(new Set(transport.recipients).size).toBe(250);
    expect(transport.recipients).toHaveLength(250);

    const messages = await messagesOf(campaignId);
    expect(
      messages.every((m) => m.status === "sent" && m.providerMessageId && m.sentAt && m.transport === "resend"),
    ).toBe(true);
    expect((await getCampaign(ws.ctx(), campaignId))?.status).toBe("sent");
    // Une Activité email_sent par message, objet non résolu, sans adresse
    const activities = await db
      .select()
      .from(interactions)
      .where(and(eq(interactions.workspaceId, ws.workspaceId), eq(interactions.type, "email_sent")));
    expect(activities).toHaveLength(250);
    expect(activities[0]).toMatchObject({ content: "Bonjour {{prenom}}, nos nouvelles", createdBy: null });
    expect(activities[0]?.metadata).toMatchObject({ campaignId, transport: "resend" });
    expect(JSON.stringify(activities[0]?.metadata)).not.toContain("@");
  });

  it("chaque e-mail : From, Reply-To, en-têtes de désinscription, objet résolu, jeton propre au contact", async () => {
    await launched(2);
    const transport = new FakeTransport();
    await run(transport);
    const emails = transport.calls.flatMap((c) => c.emails);
    expect(emails[0]?.from).toBe('"Medo BLM" <envoi@mail.test.invalid>');
    expect(emails[0]?.replyTo).toBe("medo@exemple.fr");
    expect(emails.every((e) => e.headers["List-Unsubscribe-Post"] === "List-Unsubscribe=One-Click")).toBe(true);
    expect(new Set(emails.map((e) => e.headers["List-Unsubscribe"])).size).toBe(2);
    expect(emails.map((e) => e.subject).sort()).toEqual([
      "Bonjour Awa, nos nouvelles",
      "Bonjour cher ami, nos nouvelles",
    ]);
    expect(emails.every((e) => e.html.includes("BLM Consulting SAS") && !e.html.includes("{{"))).toBe(true);
  });

  it("deux exécutions simultanées : aucun message servi deux fois", async () => {
    await launched(250);
    const transport = new FakeTransport();
    await Promise.all([run(transport), run(transport)]);
    expect(transport.recipients).toHaveLength(250);
    expect(new Set(transport.recipients).size).toBe(250);
    const [row] = await db
      .select()
      .from(emailUsage)
      .where(and(eq(emailUsage.workspaceId, ws.workspaceId), eq(emailUsage.kind, "day")));
    expect(row?.reservedCount).toBe(250);
  });

  it("transport simulé : message rendu conservé, marqué « simulé », même Activité", async () => {
    const campaignId = await launched(2);
    const transport = new SimulatedTransport();
    await dispatchEmails({ workspaceId: ws.workspaceId, transport });
    const messages = await messagesOf(campaignId);
    expect(messages.every((m) => m.transport === "simulated" && m.providerMessageId === null)).toBe(true);
    expect(messages[0]?.rendered).toMatchObject({
      subject: expect.any(String),
      html: expect.stringContaining("Me désinscrire"),
    });
    expect(transport.sent).toHaveLength(2);
    const activities = await db
      .select()
      .from(interactions)
      .where(and(eq(interactions.workspaceId, ws.workspaceId), eq(interactions.type, "email_sent")));
    expect(activities).toHaveLength(2);
    expect(activities[0]?.metadata).toMatchObject({ transport: "simulated" });
  });
});

describe("interruption et reprise", () => {
  it("lot resté « sending » plus de 10 minutes : repris avec le MÊME lot et la même clé d'idempotence", async () => {
    const campaignId = await launched(30);
    const crashing = new FakeTransport(() => {
      throw new Error("processus interrompu");
    });
    await expect(run(crashing)).rejects.toThrow();
    const stuck = await messagesOf(campaignId);
    expect(stuck.every((m) => m.status === "sending" && m.dispatchBatchId && m.lockedAt)).toBe(true);
    const batchId = stuck[0]?.dispatchBatchId;
    expect(new Set(stuck.map((m) => m.dispatchBatchId)).size).toBe(1);

    // Avant 10 minutes : rien n'est repris
    const early = new FakeTransport();
    await run(early, { now: () => new Date(Date.now() + STUCK_AFTER_MS - 60_000) });
    expect(early.calls).toHaveLength(0);

    const recovery = new FakeTransport();
    const summary = await run(recovery, { now: () => new Date(Date.now() + STUCK_AFTER_MS + 60_000) });
    expect(summary).toMatchObject({ reclaimed: 30, sent: 30 });
    expect(recovery.calls).toHaveLength(1);
    expect(recovery.calls[0]?.key).toBe(`batch:${batchId}`);
    expect(crashing.calls[0]?.key).toBe(`batch:${batchId}`);
    expect(new Set(recovery.recipients).size).toBe(30);
  });
});

describe("réessais et échecs", () => {
  it("erreur temporaire : réessayée après 2 puis 10 minutes, puis échec visible ; même clé de lot", async () => {
    const campaignId = await launched(3);
    const failing = new FakeTransport((call) => call.emails.map(() => ({ status: "retryable", code: "rate_limited" })));
    // Relatif : une date en dur finit par passer (messages créés avec now() de la base). +10 min couvre la dérive d'horloge du conteneur
    const t0 = new Date(Date.now() + 10 * 60_000);
    await run(failing, { now: () => t0 });
    let rows = await messagesOf(campaignId);
    expect(rows.every((m) => m.status === "queued" && m.attempts === 1 && m.lastErrorCode === "rate_limited")).toBe(
      true,
    );
    expect(rows[0]?.nextAttemptAt?.getTime()).toBe(t0.getTime() + 2 * 60_000);

    // Pas avant l'échéance
    await run(failing, { now: () => new Date(t0.getTime() + 60_000) });
    expect(failing.calls).toHaveLength(1);

    const t1 = new Date(t0.getTime() + 2 * 60_000 + 1000);
    await run(failing, { now: () => t1 });
    rows = await messagesOf(campaignId);
    expect(rows.every((m) => m.status === "queued" && m.attempts === 2)).toBe(true);
    expect(rows[0]?.nextAttemptAt?.getTime()).toBe(t1.getTime() + 10 * 60_000);

    const t2 = new Date(t1.getTime() + 10 * 60_000 + 1000);
    const summary = await run(failing, { now: () => t2 });
    rows = await messagesOf(campaignId);
    expect(summary.failed).toBe(3);
    expect(
      rows.every((m) => m.status === "failed" && m.attempts === 3 && m.lastErrorCode === "rate_limited" && m.failedAt),
    ).toBe(true);
    expect(new Set(failing.calls.map((c) => c.key)).size).toBe(1);
  });

  it("réessai réussi : un seul envoi accepté par message", async () => {
    const campaignId = await launched(3);
    const flaky = new FakeTransport((_, index) =>
      index === 0 ? [{ status: "retryable", code: "provider_unavailable" }, accepted(), accepted()] : [accepted()],
    );
    // Relatif : une date en dur finit par passer (messages créés avec now() de la base). +10 min couvre la dérive d'horloge du conteneur
    const t0 = new Date(Date.now() + 10 * 60_000);
    await run(flaky, { now: () => t0 });
    await run(flaky, { now: () => new Date(t0.getTime() + 3 * 60_000) });
    const rows = await messagesOf(campaignId);
    expect(rows.every((m) => m.status === "sent")).toBe(true);
    expect(rows.filter((m) => m.attempts === 2)).toHaveLength(1);
  });

  it("erreur définitive sur un message : échec visible, les autres partent", async () => {
    const campaignId = await launched(5);
    const transport = new FakeTransport((call) =>
      call.emails.map((_, i) => (i === 2 ? { status: "rejected", code: "validation" } : accepted())),
    );
    await run(transport);
    const rows = await messagesOf(campaignId);
    expect(rows.filter((m) => m.status === "sent")).toHaveLength(4);
    expect(rows.filter((m) => m.status === "failed")).toMatchObject([{ lastErrorCode: "validation", attempts: 1 }]);
    expect((await getCampaign(ws.ctx(), campaignId))?.hasFailures).toBe(true);
  });

  it("lot refusé pour validation : chaque message est retenté SEUL (clé msg:<id>) ; l'adresse invalide seule échoue", async () => {
    const campaignId = await launched(4);
    let badAddress = "";
    const transport = new FakeTransport((call) => {
      if (call.kind === "batch") {
        badAddress = call.emails[1]?.to ?? "";
        return call.emails.map(() => ({ status: "rejected", code: "validation", scope: "batch" }));
      }
      return [call.emails[0]?.to === badAddress ? { status: "rejected", code: "validation" } : accepted()];
    });
    await run(transport);
    expect(transport.calls.map((c) => c.kind)).toEqual(["batch", "one", "one", "one", "one"]);
    expect(transport.calls.slice(1).every((c) => c.key.startsWith("msg:"))).toBe(true);
    const rows = await messagesOf(campaignId);
    expect(rows.filter((m) => m.status === "sent")).toHaveLength(3);
    expect(rows.filter((m) => m.status === "failed")).toHaveLength(1);
  });

  it("conflit d'idempotence : échec sans nouvel essai automatique", async () => {
    const campaignId = await launched(2);
    const transport = new FakeTransport((call) =>
      call.emails.map(() => ({ status: "rejected", code: "idempotency_conflict", scope: "batch" })),
    );
    await run(transport);
    await run(transport, { now: () => new Date(Date.now() + 3_600_000) });
    expect(transport.calls).toHaveLength(1);
    expect(
      (await messagesOf(campaignId)).every((m) => m.status === "failed" && m.lastErrorCode === "idempotency_conflict"),
    ).toBe(true);
  });

  it("clé de rendu manquante (UNSUBSCRIBE_SECRET absent) : fail secure, rien n'est envoyé, réessai programmé", async () => {
    const campaignId = await launched(2);
    const secret = process.env.UNSUBSCRIBE_SECRET;
    delete process.env.UNSUBSCRIBE_SECRET;
    try {
      const transport = new FakeTransport();
      await run(transport);
      expect(transport.calls).toHaveLength(0);
      expect(
        (await messagesOf(campaignId)).every((m) => m.status === "queued" && m.lastErrorCode === "render_error"),
      ).toBe(true);
    } finally {
      process.env.UNSUBSCRIBE_SECRET = secret;
    }
  });
});

describe("plafonds", () => {
  it("plafond du jour : le reliquat part le lendemain, jamais de dépassement", async () => {
    await setupSender(ws, { daily: 150, monthly: 1000 });
    const campaignId = await launched(250);
    const transport = new FakeTransport();
    const first = await run(transport, { now: day(0) });
    expect(first).toMatchObject({ sent: 150, isLimited: true, completedCampaigns: 0 });
    expect((await messagesOf(campaignId)).filter((m) => m.status === "queued")).toHaveLength(100);
    expect((await getCampaign(ws.ctx(), campaignId))?.status).toBe("sending");

    const sameDay = await run(transport, { now: day(0) });
    expect(sameDay.sent).toBe(0);
    const next = await run(transport, { now: day(1) });
    expect(next).toMatchObject({ sent: 100, completedCampaigns: 1 });
    expect(new Set(transport.recipients).size).toBe(250);
  });

  it("plafond du mois : jamais dépassé, la file attend le mois suivant", async () => {
    await setupSender(ws, { daily: 100, monthly: 120 });
    await launched(250);
    const transport = new FakeTransport();
    await run(transport, { now: day(0) });
    await run(transport, { now: day(1) });
    await run(transport, { now: day(2) });
    expect(transport.recipients).toHaveLength(120);
    const january = await run(transport, { now: dayOfFollowingMonth });
    expect(january.sent).toBe(100);
  });

  it("plafond sous concurrence : deux exécutions simultanées ne dépassent jamais le plafond", async () => {
    await setupSender(ws, { daily: 120, monthly: 1000 });
    await launched(250);
    const transport = new FakeTransport();
    await Promise.all([
      run(transport, { now: day(0) }),
      run(transport, { now: day(0) }),
      run(transport, { now: day(0) }),
    ]);
    expect(transport.recipients).toHaveLength(120);
    expect(new Set(transport.recipients).size).toBe(120);
    const [usage] = await db
      .select()
      .from(emailUsage)
      .where(and(eq(emailUsage.workspaceId, ws.workspaceId), eq(emailUsage.kind, "day")));
    expect(usage?.reservedCount).toBe(120);
  });

  it("un lot refusé rend ses emplacements", async () => {
    await setupSender(ws, { daily: 100, monthly: 1000 });
    await launched(50);
    const failing = new FakeTransport((call) => call.emails.map(() => ({ status: "rejected", code: "validation" })));
    await run(failing, { now: day(0) });
    const [usage] = await db
      .select()
      .from(emailUsage)
      .where(and(eq(emailUsage.workspaceId, ws.workspaceId), eq(emailUsage.kind, "day")));
    expect(usage?.reservedCount).toBe(0);
  });

  it("plafond effectif = le plus bas du workspace et de la plateforme", async () => {
    await setupSender(ws, { daily: 500 });
    await launched(30);
    process.env.EMAIL_DAILY_LIMIT_MAX = "10";
    try {
      const transport = new FakeTransport();
      await run(transport);
      expect(transport.recipients).toHaveLength(10);
    } finally {
      delete process.env.EMAIL_DAILY_LIMIT_MAX;
    }
  });
});

describe("éligibilité relue avant l'envoi", () => {
  it("devenu injoignable ou désinscrit entre le lancement et l'envoi : « skipped » avec motif, jamais servi", async () => {
    await insertGrantedContacts(ws, 4);
    const campaignId = await createReadyCampaign(ws);
    await launchWithPreview(ws, campaignId);
    const [a, b, c] = await messagesOf(campaignId);
    await db
      .update(contacts)
      .set({ unreachableAt: new Date() })
      .where(eq(contacts.id, a?.contactId as string));
    await db
      .update(contacts)
      .set({ consentStatus: "withdrawn", consentWithdrawnAt: new Date(), consentWithdrawnReason: "link" })
      .where(eq(contacts.id, b?.contactId as string));
    await db
      .update(contacts)
      .set({ email: "invalide-sans-arobase" })
      .where(eq(contacts.id, c?.contactId as string));
    const transport = new FakeTransport();
    const summary = await run(transport);
    expect(summary).toMatchObject({ sent: 1, skipped: 3 });
    const rows = new Map((await messagesOf(campaignId)).map((m) => [m.id, m]));
    expect(rows.get(a?.id as string)).toMatchObject({ status: "skipped", skipReason: "unreachable" });
    expect(rows.get(b?.id as string)).toMatchObject({ status: "skipped", skipReason: "unsubscribed" });
    expect(rows.get(c?.id as string)).toMatchObject({ status: "skipped", skipReason: "invalid_email" });
    expect(transport.recipients).toHaveLength(1);
    const [usage] = await db
      .select()
      .from(emailUsage)
      .where(and(eq(emailUsage.workspaceId, ws.workspaceId), eq(emailUsage.kind, "day")));
    expect(usage?.reservedCount).toBe(1);
  });

  it("lot repris après une interruption : un contact désinscrit entre-temps n'est jamais servi, les autres le sont une fois", async () => {
    const campaignId = await launched(5);
    const crashing = new FakeTransport(() => {
      throw new Error("processus interrompu");
    });
    await expect(run(crashing)).rejects.toThrow();
    const stuck = await messagesOf(campaignId);
    expect(stuck.every((m) => m.status === "sending")).toBe(true);
    // Désinscription pendant que le lot est « en cours » : seuls les messages en attente (queued) sont annulés par le retrait
    const target = stuck[0];
    await db.transaction((tx) => withdrawConsentInTx(tx, ws.workspaceId, target?.contactId as string, "link"));
    expect((await messagesOf(campaignId)).find((m) => m.id === target?.id)?.status).toBe("sending");

    const recovery = new FakeTransport();
    const summary = await run(recovery, { now: () => new Date(Date.now() + STUCK_AFTER_MS + 60_000) });
    expect(summary).toMatchObject({ reclaimed: 5, sent: 4, skipped: 1 });
    const rows = new Map((await messagesOf(campaignId)).map((m) => [m.id, m]));
    expect(rows.get(target?.id as string)).toMatchObject({ status: "skipped", skipReason: "unsubscribed" });
    expect(recovery.recipients).toHaveLength(4);
    expect(recovery.recipients).not.toContain(
      (
        await db
          .select()
          .from(contacts)
          .where(eq(contacts.id, target?.contactId as string))
      )[0]?.email,
    );
  });

  it("Expéditeur incomplet : le workspace est sauté, rien ne part", async () => {
    const campaignId = await launched(3);
    const { emailSettings } = await import("@/db/schema");
    await db.update(emailSettings).set({ legalAddress: null }).where(eq(emailSettings.workspaceId, ws.workspaceId));
    const transport = new FakeTransport();
    await run(transport);
    expect(transport.calls).toHaveLength(0);
    expect((await messagesOf(campaignId)).every((m) => m.status === "queued")).toBe(true);
  });
});
