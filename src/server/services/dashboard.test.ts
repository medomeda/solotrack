import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contactTags } from "@/db/schema";
import { db } from "@/lib/db";
import { parseDashboardPeriod } from "@/server/schemas/dashboard-period";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

import { DASHBOARD_RECENT_LIMIT, getDashboardStats, getFirstContactDay } from "./dashboard";

let a: TestWorkspace;
let b: TestWorkspace;

beforeEach(async () => {
  a = await createTestWorkspace("a");
  b = await createTestWorkspace("b");
});
afterEach(cleanup);

/** Midi UTC du jour donné (AAAA-MM-JJ) décalé de `days` jours : toujours le même jour à Paris. */
function noonUtc(isoDate: string, days = 0): Date {
  const date = new Date(`${isoDate}T12:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

/** 0 h 30 heure de Paris le jour donné (UTC+1 ou UTC+2 selon l'heure d'été). */
function halfPastMidnightParis(isoDate: string): Date {
  const parisHour = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "numeric", hourCycle: "h23" });
  const candidates = ["+01:00", "+02:00"].map((offset) => new Date(`${isoDate}T00:30:00${offset}`));
  const hourOf = (date: Date) => Number(parisHour.formatToParts(date).find((part) => part.type === "hour")?.value);
  const match = candidates.find((date) => hourOf(date) === 0);
  if (!match) throw new Error("Décalage de Paris introuvable");
  return match;
}

// Période fixe : les tests ne dépendent pas du jour où ils tournent
const PERIOD = parseDashboardPeriod({ periode: "perso", du: "2026-11-01", au: "2026-11-10" }, "2026-11-28");

describe("getDashboardStats", () => {
  it("workspace vide : zéros, Étapes à 0, aucune origine ni contact récent", async () => {
    const stats = await getDashboardStats(a.ctx(), PERIOD);
    expect(stats).toMatchObject({ total: 0, newInPeriod: 0, newInPreviousPeriod: 0, taggedCount: 0, customerCount: 0 });
    expect(stats.timeline).toHaveLength(10);
    expect(stats.timeline.every((bucket) => bucket.count === 0)).toBe(true);
    expect(stats.byStage).toHaveLength(a.stageIds.length);
    expect(stats.byStage.every((row) => row.count === 0)).toBe(true);
    expect(stats.newBySource).toEqual([]);
    expect(stats.recentContacts).toEqual([]);
  });

  it("nouveaux contacts : période et période précédente comptées séparément, bornes de Paris incluses", async () => {
    await insertTestContact(a, { createdAt: noonUtc("2026-11-01") });
    await insertTestContact(a, { createdAt: noonUtc("2026-11-10") });
    // 1er novembre à 0 h 30 à Paris (encore le 31 octobre en UTC) : dans la période
    await insertTestContact(a, { createdAt: halfPastMidnightParis("2026-11-01") });
    // 11 novembre à 0 h 30 à Paris : hors période (le 10 novembre en UTC)
    await insertTestContact(a, { createdAt: halfPastMidnightParis("2026-11-11") });
    await insertTestContact(a, { createdAt: noonUtc("2026-10-31") });
    await insertTestContact(a, { createdAt: noonUtc("2026-10-22") });
    await insertTestContact(a, { createdAt: noonUtc("2026-10-21") });

    const stats = await getDashboardStats(a.ctx(), PERIOD);
    expect(stats).toMatchObject({ total: 7, newInPeriod: 3, newInPreviousPeriod: 2 });
    expect(stats.timeline[0]).toEqual({ start: "2026-11-01", end: "2026-11-01", count: 2 });
    expect(stats.timeline.at(-1)).toEqual({ start: "2026-11-10", end: "2026-11-10", count: 1 });
  });

  it("Étapes : toute la base ; origines : nouveaux contacts de la période seulement", async () => {
    const [first, second] = a.stageIds;
    const inPeriod = noonUtc("2026-11-05");
    await insertTestContact(a, { stageId: second, createdAt: inPeriod, values: { sourceId: a.sourceId } });
    await insertTestContact(a, { stageId: second, createdAt: inPeriod, values: { sourceId: a.sourceId } });
    await insertTestContact(a, { stageId: first, createdAt: inPeriod });
    await insertTestContact(a, { stageId: null, createdAt: inPeriod });
    // Hors période : compte dans les Étapes, pas dans les origines
    await insertTestContact(a, { stageId: first, createdAt: noonUtc("2026-09-01"), values: { sourceId: a.sourceId } });

    const stats = await getDashboardStats(a.ctx(), PERIOD);
    expect(stats.byStage.map((row) => row.id)).toEqual([...a.stageIds, null]);
    expect(stats.byStage.find((row) => row.id === second)?.count).toBe(2);
    expect(stats.byStage.find((row) => row.id === first)?.count).toBe(2);
    expect(stats.byStage.at(-1)).toMatchObject({ name: "Sans étape", color: null, count: 1 });
    expect(stats.newBySource).toEqual([
      expect.objectContaining({ id: a.sourceId, count: 2 }),
      expect.objectContaining({ id: null, name: "Non renseignée", count: 2 }),
    ]);
  });

  it("clients et élèves : comptés ensemble, prospects exclus", async () => {
    await insertTestContact(a, { values: { type: "client" } });
    await insertTestContact(a, { values: { type: "student" } });
    await insertTestContact(a, { values: { type: "prospect" } });
    expect((await getDashboardStats(a.ctx(), PERIOD)).customerCount).toBe(2);
  });

  it("contacts segmentés : un contact à plusieurs étiquettes ne compte qu'une fois", async () => {
    const tagged = await insertTestContact(a);
    await insertTestContact(a);
    await db.insert(contactTags).values([
      { workspaceId: a.workspaceId, contactId: tagged.id, tagId: a.tagIds[0] as string },
      { workspaceId: a.workspaceId, contactId: tagged.id, tagId: a.tagIds[1] as string },
    ]);
    expect((await getDashboardStats(a.ctx(), PERIOD)).taggedCount).toBe(1);
  });

  it(`contacts récents : les ${DASHBOARD_RECENT_LIMIT} plus récents, avec leur Étape`, async () => {
    const now = Date.now();
    for (let i = 0; i < DASHBOARD_RECENT_LIMIT + 2; i++) {
      await insertTestContact(a, {
        email: `r${i}@test.invalid`,
        stageId: a.stageIds[0],
        createdAt: new Date(now - i * 60_000),
      });
    }
    const { recentContacts } = await getDashboardStats(a.ctx(), PERIOD);
    expect(recentContacts.map((c) => c.email)).toEqual(["r0", "r1", "r2", "r3", "r4"].map((e) => `${e}@test.invalid`));
    expect(recentContacts[0]?.stageName).toBeTruthy();
  });

  it("premier contact : jour de Paris du plus ancien, null si la base est vide, propre au workspace", async () => {
    expect(await getFirstContactDay(a.ctx())).toBeNull();
    await insertTestContact(b, { createdAt: noonUtc("2020-01-01") });
    await insertTestContact(a, { createdAt: noonUtc("2025-03-14") });
    await insertTestContact(a, { createdAt: halfPastMidnightParis("2024-07-01") });
    expect(await getFirstContactDay(a.ctx())).toBe("2024-07-01");
  });

  it("isolation : les contacts du workspace B n'apparaissent jamais dans les chiffres de A", async () => {
    await insertTestContact(b, {
      stageId: b.stageIds[0],
      createdAt: noonUtc("2026-11-05"),
      values: { sourceId: b.sourceId },
    });
    const stats = await getDashboardStats(a.ctx(), PERIOD);
    expect(stats.total).toBe(0);
    expect(stats.newInPeriod).toBe(0);
    expect(stats.newBySource).toEqual([]);
    expect(stats.timeline.every((bucket) => bucket.count === 0)).toBe(true);
    expect(stats.recentContacts).toEqual([]);
    expect(stats.byStage.map((row) => row.id)).toEqual(a.stageIds);
    expect(stats.byStage.every((row) => row.count === 0)).toBe(true);
  });
});
