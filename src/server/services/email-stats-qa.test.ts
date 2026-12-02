// Revue QA de l'épic 3.4 (base blm_test) : webhook de clic (rejeu, concurrence, contacts désinscrits, lien hostile),
// ouvertures, taux plafonné, heure d'été / d'hiver de Paris, série des 12 semaines, Campagne sans envoi.
import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, emailEvents, emailMessages, emailSettings, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { parseDashboardPeriod } from "@/server/schemas/dashboard-period";
import { applyResendEvent, resendEventSchema, sanitizeClickLink } from "@/server/services/email-webhook";
import { createReadyCampaign, insertGrantedContacts, setupSender } from "@/test/email-fixtures";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

import { getCampaignEngagement, getEmailOverviewStats, rate } from "./email-stats";

let ws: TestWorkspace;
beforeEach(async () => {
  ws = await createTestWorkspace("stats-qa");
  await setupSender(ws);
});
afterEach(cleanup);

async function addMessage(
  campaignId: string,
  contactId: string | null,
  over: { sentAt?: Date; delivered?: boolean; kind?: "campaign" | "test"; providerId?: string } = {},
) {
  const sentAt = over.sentAt ?? new Date(Date.now() - 86_400_000);
  const providerId = over.providerId ?? `re_${uniqueSuffix()}`;
  const [row] = await db
    .insert(emailMessages)
    .values({
      workspaceId: ws.workspaceId,
      campaignId,
      contactId,
      kind: over.kind ?? "campaign",
      toEmail: over.kind === "test" ? "moi@exemple.fr" : null,
      status: over.delivered ? "delivered" : "sent",
      dedupeKey: over.kind === "test" ? `test:${campaignId}:${uniqueSuffix()}` : `campaign:${campaignId}:${contactId}`,
      transport: "resend",
      providerMessageId: providerId,
      sentAt,
      deliveredAt: over.delivered ? sentAt : null,
    })
    .returning({ id: emailMessages.id });
  return { id: row?.id as string, providerId };
}

const click = (providerId: string, link?: string, createdAt?: string) =>
  resendEventSchema.parse({
    type: "email.clicked",
    created_at: createdAt,
    data: { email_id: providerId, ...(link ? { click: { link } } : {}) },
  });
const apply = (svixId: string, event: ReturnType<typeof click>) =>
  db.transaction((tx) => applyResendEvent(tx, svixId, event));
const eventsOf = () => db.select().from(emailEvents).where(eq(emailEvents.workspaceId, ws.workspaceId));
const activities = (type: string) =>
  db
    .select({ id: interactions.id })
    .from(interactions)
    .where(and(eq(interactions.workspaceId, ws.workspaceId), eq(interactions.type, type)));

describe("webhook de clic : sécurité des effets", () => {
  it("deux événements distincts du même message (liens différents) : une Activité, first_clicked_at jamais écrasé", async () => {
    const [contactId] = await insertGrantedContacts(ws, 1);
    const campaignId = await createReadyCampaign(ws);
    const { id, providerId } = await addMessage(campaignId, contactId as string, { delivered: true });
    await apply("e1", click(providerId, "https://exemple.fr/a", "2026-11-30T10:00:00Z"));
    await apply("e2", click(providerId, "https://exemple.fr/b", "2026-11-29T10:00:00Z"));
    expect(await activities("email_clicked")).toHaveLength(1);
    const [message] = await db.select().from(emailMessages).where(eq(emailMessages.id, id));
    expect(message?.firstClickedAt?.toISOString()).toBe("2026-11-30T10:00:00.000Z");
    expect(await eventsOf()).toHaveLength(2);
  });

  it("concurrence : deux événements distincts simultanés = une seule Activité ; le même événement simultané = un seul enregistrement", async () => {
    const [contactId] = await insertGrantedContacts(ws, 1);
    const campaignId = await createReadyCampaign(ws);
    const { providerId } = await addMessage(campaignId, contactId as string, { delivered: true });
    await Promise.all([
      apply("c1", click(providerId, "https://exemple.fr/a")),
      apply("c2", click(providerId, "https://exemple.fr/b")),
      apply("c3", click(providerId, "https://exemple.fr/c")),
    ]);
    expect(await activities("email_clicked")).toHaveLength(1);
    const outcomes = await Promise.all([
      apply("same", click(providerId, "https://exemple.fr/z")),
      apply("same", click(providerId, "https://exemple.fr/z")),
    ]);
    expect(outcomes.filter((o) => o === "applied")).toHaveLength(1);
    expect((await eventsOf()).filter((e) => e.providerEventId === "same")).toHaveLength(1);
  });

  it("message inconnu : ignoré, aucune écriture", async () => {
    expect(await apply("u1", click("re_inconnu", "https://exemple.fr/a"))).toBe("ignored");
    expect(await eventsOf()).toHaveLength(0);
    expect(await activities("email_clicked")).toHaveLength(0);
  });

  it("clic d'un contact désinscrit et injoignable : compté, consentement et joignabilité inchangés, aucune autre Activité", async () => {
    const [contactId] = await insertGrantedContacts(ws, 1);
    const campaignId = await createReadyCampaign(ws);
    await db
      .update(contacts)
      .set({
        consentStatus: "withdrawn",
        consentWithdrawnAt: sql`now()`,
        consentWithdrawnReason: "link",
        unreachableAt: sql`now()`,
      })
      .where(eq(contacts.id, contactId as string));
    const { providerId } = await addMessage(campaignId, contactId as string, { delivered: true });
    const [before] = await db
      .select()
      .from(contacts)
      .where(eq(contacts.id, contactId as string));
    expect(await apply("w1", click(providerId, "https://exemple.fr/a"))).toBe("applied");
    const [after] = await db
      .select()
      .from(contacts)
      .where(eq(contacts.id, contactId as string));
    expect(after).toEqual(before);
    const all = await db
      .select({ type: interactions.type })
      .from(interactions)
      .where(eq(interactions.contactId, contactId as string));
    expect(all.map((row) => row.type)).toEqual(["email_clicked"]);
    expect((await getCampaignEngagement(ws.ctx(), campaignId))?.uniqueClicks).toBe(1);
  });

  it("message de test : événement conservé mais aucune Activité, exclu des statistiques", async () => {
    const campaignId = await createReadyCampaign(ws);
    const { providerId } = await addMessage(campaignId, null, { kind: "test", delivered: true });
    await apply("t1", click(providerId, "https://exemple.fr/a"));
    expect(await activities("email_clicked")).toHaveLength(0);
    const stats = await getEmailOverviewStats(ws.ctx(), parseDashboardPeriod({ periode: "12m" }));
    expect(stats.totals).toMatchObject({ sent: 0, uniqueClicks: 0, totalClicks: 0 });
  });

  it("ouvertures : réglage désactivé = aucune écriture ; activé = première date conservée", async () => {
    const [contactId] = await insertGrantedContacts(ws, 1);
    const campaignId = await createReadyCampaign(ws);
    const { id, providerId } = await addMessage(campaignId, contactId as string, { delivered: true });
    const opened = (at: string) =>
      resendEventSchema.parse({ type: "email.opened", created_at: at, data: { email_id: providerId } });
    expect(await apply("o1", opened("2026-11-30T10:00:00Z") as never)).toBe("ignored");
    expect(await eventsOf()).toHaveLength(0);
    const [off] = await db.select().from(emailMessages).where(eq(emailMessages.id, id));
    expect(off?.firstOpenedAt).toBeNull();

    await db.update(emailSettings).set({ trackOpens: true }).where(eq(emailSettings.workspaceId, ws.workspaceId));
    await apply("o2", opened("2026-11-30T10:00:00Z") as never);
    await apply("o3", opened("2026-11-29T10:00:00Z") as never);
    const [on] = await db.select().from(emailMessages).where(eq(emailMessages.id, id));
    expect(on?.firstOpenedAt?.toISOString()).toBe("2026-11-30T10:00:00.000Z");
    expect(await activities("email_opened")).toHaveLength(0);
  });

  it("lien hostile : borné, assaini à l'écriture (http(s) sans paramètres), rejeté si trop long", async () => {
    const hostile: [string, string | null][] = [
      ["javascript:alert(1)", null],
      ["data:text/html,<script>alert(1)</script>", null],
      ["https://exemple.fr/a?token=SECRET#frag", "https://exemple.fr/a"],
      ["https://exemple.fr/<img src=x onerror=alert(1)>", "https://exemple.fr/%3Cimg%20src=x%20onerror=alert(1)%3E"],
      ["https://exemple.fr/a\u0000b\u0007c\nd", "https://exemple.fr/a%00b%07cd"],
      ["pas une url", null],
      ["", null],
    ];
    for (const [raw, expected] of hostile) expect(sanitizeClickLink(raw), raw).toBe(expected);
    expect(sanitizeClickLink(`https://exemple.fr/${"a".repeat(1900)}`)?.length).toBe(500);
    expect(
      resendEventSchema.safeParse({ type: "email.clicked", data: { email_id: "x", click: { link: "a".repeat(2001) } } })
        .success,
    ).toBe(false);

    const [contactId] = await insertGrantedContacts(ws, 1);
    const campaignId = await createReadyCampaign(ws);
    const { providerId } = await addMessage(campaignId, contactId as string, { delivered: true });
    await apply("h1", click(providerId, "javascript:alert(1)"));
    const [stored] = await eventsOf();
    expect(stored?.data).toEqual({ link: null });
  });
});

describe("exactitude des statistiques (cas limites)", () => {
  it("rate : jamais NaN, Infinity ni plus de 100 %", () => {
    expect(rate(0, 0)).toBeNull();
    expect(rate(5, 0)).toBeNull();
    expect(rate(3, 2)).toBe(1);
    expect(rate(1, 4)).toBe(0.25);
  });

  it("clic reçu sur un message non délivré : taux plafonné à 100 %", async () => {
    const [contactId] = await insertGrantedContacts(ws, 1);
    const campaignId = await createReadyCampaign(ws);
    const delivered = await addMessage(campaignId, contactId as string, { delivered: true });
    const [other] = await insertGrantedContacts(ws, 1);
    const notDelivered = await addMessage(campaignId, other as string, { delivered: false });
    await apply("n1", click(delivered.providerId, "https://exemple.fr/a"));
    await apply("n2", click(notDelivered.providerId, "https://exemple.fr/a"));
    const stats = await getCampaignEngagement(ws.ctx(), campaignId);
    expect(stats).toMatchObject({ delivered: 1, uniqueClicks: 2, clickRate: 1 });
    const overview = await getEmailOverviewStats(ws.ctx(), parseDashboardPeriod({ periode: "12m" }));
    expect(overview.totals.clickRate).toBe(1);
  });

  it("Campagne sans envoi (brouillon) : zéros et taux null, jamais d'erreur", async () => {
    const campaignId = await createReadyCampaign(ws);
    const stats = await getCampaignEngagement(ws.ctx(), campaignId);
    expect(stats).toMatchObject({ sent: 0, delivered: 0, uniqueClicks: 0, clickRate: null, deliveredRate: null });
    expect(stats?.topLinks).toEqual([]);
  });

  it("heure d'été et d'hiver de Paris : bornes exactes au changement d'heure", async () => {
    const campaignId = await createReadyCampaign(ws);
    const contactIds = await insertGrantedContacts(ws, 8);
    const at = async (index: number, iso: string) =>
      addMessage(campaignId, contactIds[index] as string, { sentAt: new Date(iso) });
    // Passage à l'heure d'été : dimanche 29 mars 2026 (23 h de jour civil), Paris = UTC+1 avant, UTC+2 après
    await at(0, "2026-03-28T22:59:59Z"); // 28 mars 23:59:59 Paris : hors
    await at(1, "2026-03-28T23:00:00Z"); // 29 mars 00:00 Paris : dans
    await at(2, "2026-03-29T21:59:59Z"); // 29 mars 23:59:59 (UTC+2) : dans
    await at(3, "2026-03-29T22:00:00Z"); // 30 mars 00:00 Paris : hors
    const spring = await getEmailOverviewStats(
      ws.ctx(),
      parseDashboardPeriod({ periode: "perso", du: "2026-03-29", au: "2026-03-29" }, "2026-12-31"),
    );
    expect(spring.totals.sent).toBe(2);
    // Retour à l'heure d'hiver : dimanche 25 octobre 2026 (25 h)
    await at(4, "2026-10-24T21:59:59Z"); // 24 oct. 23:59:59 (UTC+2) : hors
    await at(5, "2026-10-24T22:00:00Z"); // 25 oct. 00:00 : dans
    await at(6, "2026-10-25T22:59:59Z"); // 25 oct. 23:59:59 (UTC+1) : dans
    await at(7, "2026-10-25T23:00:00Z"); // 26 oct. 00:00 : hors
    const autumn = await getEmailOverviewStats(
      ws.ctx(),
      parseDashboardPeriod({ periode: "perso", du: "2026-10-25", au: "2026-10-25" }, "2026-12-31"),
    );
    expect(autumn.totals.sent).toBe(2);
  });

  it("période « Tout » : inclut un ancien envoi ; série de 12 lundis consécutifs, semaine en cours en dernier", async () => {
    const [contactId, oldContactId] = await insertGrantedContacts(ws, 2);
    const campaignId = await createReadyCampaign(ws);
    await addMessage(campaignId, contactId as string);
    await addMessage(campaignId, oldContactId as string, { sentAt: new Date("2025-06-15T10:00:00Z") });
    const all = await getEmailOverviewStats(
      ws.ctx(),
      parseDashboardPeriod({ periode: "tout" }, undefined, "2025-01-01"),
    );
    expect(all.totals.sent).toBe(2);
    expect(all.weekly).toHaveLength(12);
    for (const point of all.weekly) expect(new Date(`${point.weekStart}T00:00:00Z`).getUTCDay()).toBe(1);
    for (let i = 1; i < 12; i++) {
      const gap =
        Date.parse(`${all.weekly[i]?.weekStart}T00:00:00Z`) - Date.parse(`${all.weekly[i - 1]?.weekStart}T00:00:00Z`);
      expect(gap).toBe(7 * 86_400_000);
    }
    // L'envoi de 2025 est hors série, celui d'hier y est
    expect(all.weekly.reduce((sum, point) => sum + point.sent, 0)).toBe(1);
  });
});
