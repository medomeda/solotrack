// Statistiques d'engagement (base blm_test) : totaux, rejeu, unicité des clics, taux « — », tests exclus, ouvertures, Paris, isolation.
import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { emailEvents, emailMessages, emailSettings, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { parseDashboardPeriod } from "@/server/schemas/dashboard-period";
import { applyResendEvent } from "@/server/services/email-webhook";
import { createReadyCampaign, insertGrantedContacts, setupSender } from "@/test/email-fixtures";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

import { getCampaignEngagement, getEmailOverviewStats } from "./email-stats";

let a: TestWorkspace;
let b: TestWorkspace;
beforeEach(async () => {
  a = await createTestWorkspace("stats-a");
  b = await createTestWorkspace("stats-b");
  await setupSender(a);
  await setupSender(b);
});
afterEach(cleanup);

const DAY_MS = 86_400_000;
/** Il y a `days` jours à midi UTC : toujours le même jour à Paris, jamais une date en dur. */
const daysAgo = (days: number) => {
  const now = new Date();
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 12) - days * DAY_MS);
};
const WIDE = () => parseDashboardPeriod({ periode: "12m" });

type MessageOptions = {
  sentAt?: Date | null;
  delivered?: boolean;
  bounced?: boolean;
  complained?: boolean;
  unsubscribed?: boolean;
  providerId?: string;
};

async function addMessage(ws: TestWorkspace, campaignId: string, contactId: string, options: MessageOptions = {}) {
  const sentAt = "sentAt" in options ? options.sentAt : daysAgo(1);
  const [row] = await db
    .insert(emailMessages)
    .values({
      workspaceId: ws.workspaceId,
      campaignId,
      contactId,
      status: sentAt ? (options.delivered ? "delivered" : "sent") : "queued",
      dedupeKey: `campaign:${campaignId}:${contactId}`,
      transport: sentAt ? "resend" : null,
      providerMessageId: options.providerId ?? null,
      sentAt,
      deliveredAt: options.delivered ? sentAt : null,
      bouncedAt: options.bounced ? sentAt : null,
      complainedAt: options.complained ? sentAt : null,
      unsubscribedAt: options.unsubscribed ? sentAt : null,
    })
    .returning({ id: emailMessages.id });
  if (!row) throw new Error("message non créé");
  return row.id;
}

async function addEvent(ws: TestWorkspace, messageId: string, type: "clicked" | "opened", link?: string) {
  await db.insert(emailEvents).values({
    workspaceId: ws.workspaceId,
    messageId,
    providerEventId: `evt-${uniqueSuffix()}`,
    type,
    occurredAt: daysAgo(1),
    data: link ? { link } : null,
  });
}

async function setup(ws: TestWorkspace, contactCount: number) {
  const contactIds = await insertGrantedContacts(ws, contactCount);
  const campaignId = await createReadyCampaign(ws);
  return { contactIds, campaignId };
}

describe("getEmailOverviewStats", () => {
  it("workspace sans envoi : zéros, taux null, 12 semaines à zéro, aucune ouverture", async () => {
    const stats = await getEmailOverviewStats(a.ctx(), WIDE());
    expect(stats.totals).toMatchObject({
      sent: 0,
      delivered: 0,
      uniqueClicks: 0,
      clickRate: null,
      deliveredRate: null,
    });
    expect("uniqueOpens" in stats.totals).toBe(false);
    expect(stats.campaigns).toEqual([]);
    expect(stats.weekly).toHaveLength(12);
    expect(stats.weekly.every((point) => point.sent === 0 && point.clicks === 0)).toBe(true);
  });

  it("totaux cohérents avec les messages et égaux à la somme des Campagnes ; clics par destinataire unique", async () => {
    const one = await setup(a, 4);
    const two = await setup(a, 2);
    const [c1, c2, c3, c4] = one.contactIds as [string, string, string, string];
    const m1 = await addMessage(a, one.campaignId, c1, { delivered: true });
    const m2 = await addMessage(a, one.campaignId, c2, { delivered: true, unsubscribed: true });
    await addMessage(a, one.campaignId, c3, { bounced: true });
    await addMessage(a, one.campaignId, c4, { sentAt: null }); // en attente : pas envoyé
    // m1 clique trois fois (deux liens), m2 une fois : 2 destinataires uniques, 4 clics
    await addEvent(a, m1, "clicked", "https://exemple.fr/a");
    await addEvent(a, m1, "clicked", "https://exemple.fr/a");
    await addEvent(a, m1, "clicked", "https://exemple.fr/b");
    await addEvent(a, m2, "clicked", "https://exemple.fr/a");
    const [d1, d2] = two.contactIds as [string, string];
    await addMessage(a, two.campaignId, d1, { delivered: true, complained: true });
    await addMessage(a, two.campaignId, d2, { delivered: true });

    const stats = await getEmailOverviewStats(a.ctx(), WIDE());
    expect(stats.totals).toMatchObject({
      sent: 5,
      delivered: 4,
      uniqueClicks: 2,
      totalClicks: 4,
      unsubscribed: 1,
      bounced: 1,
      complained: 1,
    });
    expect(stats.totals.clickRate).toBeCloseTo(2 / 4);
    expect(stats.campaigns).toHaveLength(2);
    for (const key of [
      "sent",
      "delivered",
      "uniqueClicks",
      "totalClicks",
      "unsubscribed",
      "bounced",
      "complained",
    ] as const) {
      expect(stats.campaigns.reduce((sum, row) => sum + row[key], 0)).toBe(stats.totals[key]);
    }
    const first = stats.campaigns.find((row) => row.campaignId === one.campaignId);
    expect(first).toMatchObject({ sent: 3, delivered: 2, uniqueClicks: 2 });
    expect(stats.weekly.reduce((sum, point) => sum + point.sent, 0)).toBe(5);
    expect(stats.weekly.reduce((sum, point) => sum + point.clicks, 0)).toBe(2);
  });

  it("dénominateur nul : aucun délivré => taux de clic et de désinscription null (« — »)", async () => {
    const { contactIds, campaignId } = await setup(a, 1);
    await addMessage(a, campaignId, contactIds[0] as string, { delivered: false });
    const { totals } = await getEmailOverviewStats(a.ctx(), WIDE());
    expect(totals).toMatchObject({ sent: 1, delivered: 0, clickRate: null, unsubscribeRate: null, deliveredRate: 0 });
  });

  it("production : les messages du transport simulé sont exclus des totaux (PRD §6.1), pas en développement", async () => {
    const { contactIds, campaignId } = await setup(a, 3);
    const [c1, c2, c3] = contactIds as [string, string, string];
    await addMessage(a, campaignId, c1 as string, { delivered: true });
    await addMessage(a, campaignId, c2 as string, { delivered: true });
    const simulated = await addMessage(a, campaignId, c3 as string, { delivered: true });
    await db.update(emailMessages).set({ transport: "simulated" }).where(eq(emailMessages.id, simulated));

    // Développement (NODE_ENV=test) : tout est compté, on voit ses essais
    expect((await getEmailOverviewStats(a.ctx(), WIDE())).totals.sent).toBe(3);
    expect((await getCampaignEngagement(a.ctx(), campaignId))?.sent).toBe(3);

    vi.stubEnv("NODE_ENV", "production");
    try {
      expect((await getEmailOverviewStats(a.ctx(), WIDE())).totals.sent).toBe(2);
      expect((await getCampaignEngagement(a.ctx(), campaignId))?.sent).toBe(2);
    } finally {
      vi.unstubAllEnvs();
    }
  });

  it("messages de test exclus de tout compte", async () => {
    const { campaignId } = await setup(a, 1);
    await db.insert(emailMessages).values({
      workspaceId: a.workspaceId,
      campaignId,
      kind: "test",
      contactId: null,
      toEmail: "moi@exemple.fr",
      status: "delivered",
      dedupeKey: `test:${campaignId}:${uniqueSuffix()}`,
      transport: "resend",
      sentAt: daysAgo(1),
      deliveredAt: daysAgo(1),
    });
    const stats = await getEmailOverviewStats(a.ctx(), WIDE());
    expect(stats.totals.sent).toBe(0);
    expect(stats.campaigns).toEqual([]);
    expect((await getCampaignEngagement(a.ctx(), campaignId))?.sent).toBe(0);
  });

  it("ouvertures : absentes par défaut même avec des événements, présentes (indicatives) une fois le réglage activé", async () => {
    const { contactIds, campaignId } = await setup(a, 2);
    const m1 = await addMessage(a, campaignId, contactIds[0] as string, { delivered: true });
    await addMessage(a, campaignId, contactIds[1] as string, { delivered: true });
    await addEvent(a, m1, "opened");
    await addEvent(a, m1, "opened");

    const off = await getEmailOverviewStats(a.ctx(), WIDE());
    expect(off.tracksOpens).toBe(false);
    expect("uniqueOpens" in off.totals).toBe(false);
    expect("openRate" in off.totals).toBe(false);
    expect("uniqueOpens" in (off.campaigns[0] ?? {})).toBe(false);
    const campaignOff = await getCampaignEngagement(a.ctx(), campaignId);
    expect(campaignOff && "uniqueOpens" in campaignOff).toBe(false);

    await db.update(emailSettings).set({ trackOpens: true }).where(eq(emailSettings.workspaceId, a.workspaceId));
    const on = await getEmailOverviewStats(a.ctx(), WIDE());
    expect(on.tracksOpens).toBe(true);
    expect(on.totals.uniqueOpens).toBe(1);
    expect(on.totals.openRate).toBeCloseTo(1 / 2);
    expect((await getCampaignEngagement(a.ctx(), campaignId))?.uniqueOpens).toBe(1);
  });

  it("bornes de période à l'heure de Paris : le jour de début et le jour de fin sont inclus, la veille et le lendemain non", async () => {
    const { contactIds, campaignId } = await setup(a, 4);
    const [c1, c2, c3, c4] = contactIds as [string, string, string, string];
    // Jours civils de Paris à partir d'aujourd'hui : on calcule les instants depuis le jour Paris de la période
    const period = parseDashboardPeriod({ periode: "perso", du: "2026-03-10", au: "2026-03-12" }, "2026-12-31");
    const at = (iso: string) => new Date(iso);
    // 10 mars 0 h 30 Paris (UTC+1) = 9 mars 23 h 30 UTC : dans la période
    await addMessage(a, campaignId, c1, { sentAt: at("2026-03-09T23:30:00Z") });
    // 12 mars 23 h 30 Paris (UTC+1) = 12 mars 22 h 30 UTC : dans la période
    await addMessage(a, campaignId, c2, { sentAt: at("2026-03-12T22:30:00Z") });
    // 13 mars 0 h 30 Paris = 12 mars 23 h 30 UTC : hors période
    await addMessage(a, campaignId, c3, { sentAt: at("2026-03-12T23:30:00Z") });
    // 9 mars 23 h 30 Paris = 9 mars 22 h 30 UTC : hors période
    await addMessage(a, campaignId, c4, { sentAt: at("2026-03-09T22:30:00Z") });
    const stats = await getEmailOverviewStats(a.ctx(), period);
    expect(stats.totals.sent).toBe(2);
  });

  it("isolation : aucune statistique d'un autre workspace, ni par période ni par Campagne", async () => {
    const mine = await setup(a, 1);
    const theirs = await setup(b, 2);
    const messageB = await addMessage(b, theirs.campaignId, theirs.contactIds[0] as string, { delivered: true });
    await addMessage(b, theirs.campaignId, theirs.contactIds[1] as string, { delivered: true });
    await addEvent(b, messageB, "clicked", "https://secret.exemple.fr/x");
    await addMessage(a, mine.campaignId, mine.contactIds[0] as string, { delivered: true });

    const statsA = await getEmailOverviewStats(a.ctx(), WIDE());
    expect(statsA.totals).toMatchObject({ sent: 1, delivered: 1, uniqueClicks: 0 });
    expect(statsA.campaigns.map((row) => row.campaignId)).toEqual([mine.campaignId]);
    // Campagne de B lue depuis A : introuvable
    expect(await getCampaignEngagement(a.ctx(), theirs.campaignId)).toBeNull();
    const own = await getCampaignEngagement(b.ctx(), theirs.campaignId);
    expect(own).toMatchObject({ sent: 2, uniqueClicks: 1 });
  });
});

describe("getCampaignEngagement et liens les plus cliqués", () => {
  it("liste les liens par destinataires uniques décroissants", async () => {
    const { contactIds, campaignId } = await setup(a, 3);
    const ids = [] as string[];
    for (const contactId of contactIds) ids.push(await addMessage(a, campaignId, contactId, { delivered: true }));
    await addEvent(a, ids[0] as string, "clicked", "https://exemple.fr/rare");
    await addEvent(a, ids[0] as string, "clicked", "https://exemple.fr/populaire");
    await addEvent(a, ids[1] as string, "clicked", "https://exemple.fr/populaire");
    await addEvent(a, ids[1] as string, "clicked", "https://exemple.fr/populaire");
    const stats = await getCampaignEngagement(a.ctx(), campaignId);
    expect(stats?.topLinks).toEqual([
      { link: "https://exemple.fr/populaire", uniqueClicks: 2, totalClicks: 3 },
      { link: "https://exemple.fr/rare", uniqueClicks: 1, totalClicks: 1 },
    ]);
    expect(stats).toMatchObject({ uniqueClicks: 2, totalClicks: 4, delivered: 3 });
  });
});

describe("webhook Resend : rejeu et Activité de clic", () => {
  const clickEvent = (providerId: string, link: string) => ({
    type: "email.clicked",
    data: { email_id: providerId, click: { link } },
  });

  it("un événement rejoué n'est pas compté deux fois ; une seule Activité par contact et Campagne", async () => {
    const { contactIds, campaignId } = await setup(a, 1);
    const contactId = contactIds[0] as string;
    const providerId = `re_${uniqueSuffix()}`;
    await addMessage(a, campaignId, contactId, { delivered: true, providerId });

    const apply = (svixId: string, link: string) =>
      db.transaction((tx) => applyResendEvent(tx, svixId, clickEvent(providerId, link)));
    expect(await apply("svix-1", "https://exemple.fr/a")).toBe("applied");
    expect(await apply("svix-1", "https://exemple.fr/a")).toBe("duplicate");
    expect(await apply("svix-2", "https://exemple.fr/b")).toBe("applied");

    const stats = await getCampaignEngagement(a.ctx(), campaignId);
    expect(stats).toMatchObject({ uniqueClicks: 1, totalClicks: 2 });
    const clicks = await db
      .select({ id: interactions.id })
      .from(interactions)
      .where(and(eq(interactions.workspaceId, a.workspaceId), eq(interactions.type, "email_clicked")));
    expect(clicks).toHaveLength(1);
    const [message] = await db
      .select({ at: emailMessages.firstClickedAt })
      .from(emailMessages)
      .where(and(eq(emailMessages.workspaceId, a.workspaceId), sql`${emailMessages.firstClickedAt} is not null`));
    expect(message?.at).toBeTruthy();
  });
});
