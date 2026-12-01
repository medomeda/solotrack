// Reprise des canaux (ADR 007 §4) — base blm_test : candidats, plus ancien passage, dry-run, idempotence,
// contacts importés ou saisis jamais touchés, `updated_at` et Activités inchangés, isolation par workspace.
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { backfillAcquisitionChannels, pickBackfillChannel } from "@/server/services/acquisition-backfill";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

let a: TestWorkspace;
let b: TestWorkspace;

beforeEach(async () => {
  a = await createTestWorkspace("bf-a");
  b = await createTestWorkspace("bf-b");
});
afterEach(cleanup);

const OLD = new Date("2020-01-15T10:00:00Z");

async function addActivity(
  ws: TestWorkspace,
  contactId: string,
  type: "contact_created" | "quiz_completed",
  metadata: Record<string, unknown>,
  createdAt: Date,
) {
  await db
    .insert(interactions)
    .values({ workspaceId: ws.workspaceId, contactId, type, metadata, createdBy: null, createdAt });
}

/** Contact créé par un quiz (contact_created d'origine quiz) ; `passages` : metadata de ses quiz_completed, du plus ancien au plus récent. */
async function quizContact(ws: TestWorkspace, label: string, passages: Record<string, unknown>[]) {
  const { id } = await insertTestContact(ws, { email: `${label}@t.invalid` });
  await db.update(contacts).set({ updatedAt: OLD }).where(eq(contacts.id, id));
  await addActivity(ws, id, "contact_created", { origin: "quiz", quizId: "q" }, new Date("2025-01-01T00:00:00Z"));
  for (const [index, metadata] of passages.entries()) {
    await addActivity(ws, id, "quiz_completed", metadata, new Date(Date.UTC(2025, 1, 1 + index)));
  }
  return id;
}

async function stateOf(id: string) {
  const [row] = await db
    .select({
      channel: contacts.acquisitionChannel,
      campaign: contacts.acquisitionCampaign,
      declared: contacts.isAcquisitionDeclared,
      updatedAt: contacts.updatedAt,
    })
    .from(contacts)
    .where(eq(contacts.id, id));
  if (!row) throw new Error("contact absent");
  return row;
}

const activityCount = async (ws: TestWorkspace) =>
  (await db.select({ id: interactions.id }).from(interactions).where(eq(interactions.workspaceId, ws.workspaceId)))
    .length;

describe("pickBackfillChannel (pur)", () => {
  it("lit utm, référent et « connu par » du metadata, défensif", () => {
    expect(pickBackfillChannel({ utm: { source: "WA", campaign: "Lancement Été" } })).toEqual({
      channel: "whatsapp",
      isDeclared: false,
      campaign: "lancement-ete",
    });
    expect(pickBackfillChannel({ referrerHost: "l.facebook.com" }).channel).toBe("facebook");
    expect(pickBackfillChannel({ heardFrom: "Facebook" })).toMatchObject({ channel: "facebook", isDeclared: true });
    expect(pickBackfillChannel(null).channel).toBe("direct");
    expect(pickBackfillChannel({ referrerHost: "app.exemple.fr" }, ["app.exemple.fr"]).channel).toBe("direct");
  });
});

describe("backfillAcquisitionChannels", () => {
  async function scenario() {
    const ids = {
      // Plus ancien passage = facebook ; le suivant (instagram) ne compte pas
      first: await quizContact(a, "first", [
        { utm: { source: "facebook", campaign: "Reconversion Octobre" }, referrerHost: null, heardFrom: null },
        { utm: { source: "instagram" } },
      ]),
      declared: await quizContact(a, "declared", [{ utm: null, referrerHost: null, heardFrom: "Facebook" }]),
      direct: await quizContact(a, "direct", [{}]),
      noPassage: await quizContact(a, "nopassage", []),
      // Contact importé qui a repassé par un quiz : jamais candidat
      imported: (await insertTestContact(a, { email: "imported@t.invalid" })).id,
      manual: (await insertTestContact(a, { email: "manual@t.invalid" })).id,
      alreadySet: (await insertTestContact(a, { email: "set@t.invalid", values: { acquisitionChannel: "linkedin" } }))
        .id,
    };
    await addActivity(a, ids.imported, "contact_created", { origin: "api" }, new Date("2024-01-01T00:00:00Z"));
    await addActivity(
      a,
      ids.imported,
      "quiz_completed",
      { utm: { source: "whatsapp" } },
      new Date("2025-02-01T00:00:00Z"),
    );
    await addActivity(
      a,
      ids.alreadySet,
      "contact_created",
      { origin: "quiz", quizId: "q" },
      new Date("2024-01-01T00:00:00Z"),
    );
    await addActivity(
      a,
      ids.alreadySet,
      "quiz_completed",
      { utm: { source: "tiktok" } },
      new Date("2025-02-01T00:00:00Z"),
    );
    await db.update(contacts).set({ updatedAt: OLD }).where(eq(contacts.id, ids.imported));
    return ids;
  }

  it("canal du PLUS ANCIEN passage, déclaré/campagne, contacts hors capture jamais touchés", async () => {
    const ids = await scenario();
    const report = await backfillAcquisitionChannels({ workspaceId: a.workspaceId });

    expect(report).toMatchObject({ dryRun: false, candidates: 4, updated: 3, unattributed: 1 });
    expect(report.workspaces).toHaveLength(1);
    expect(report.workspaces[0]).toMatchObject({
      workspaceId: a.workspaceId,
      byChannel: { facebook: 2, direct: 1 },
    });
    expect(await stateOf(ids.first)).toMatchObject({
      channel: "facebook",
      campaign: "reconversion-octobre",
      declared: false,
    });
    expect(await stateOf(ids.declared)).toMatchObject({ channel: "facebook", campaign: null, declared: true });
    expect(await stateOf(ids.direct)).toMatchObject({ channel: "direct", declared: false });
    expect(await stateOf(ids.noPassage)).toMatchObject({ channel: null, campaign: null, declared: false });
    expect(await stateOf(ids.imported)).toMatchObject({ channel: null, campaign: null, declared: false });
    expect(await stateOf(ids.manual)).toMatchObject({ channel: null });
    expect((await stateOf(ids.alreadySet)).channel).toBe("linkedin");
  });

  it("ne déplace pas updated_at et ne crée aucune Activité", async () => {
    const ids = await scenario();
    const before = await activityCount(a);
    await backfillAcquisitionChannels({ workspaceId: a.workspaceId });
    expect((await stateOf(ids.first)).updatedAt.getTime()).toBe(OLD.getTime());
    expect((await stateOf(ids.declared)).updatedAt.getTime()).toBe(OLD.getTime());
    expect(await activityCount(a)).toBe(before);
  });

  it("--dry-run : même rapport, aucune écriture", async () => {
    const ids = await scenario();
    const dry = await backfillAcquisitionChannels({ workspaceId: a.workspaceId, dryRun: true });
    expect(dry).toMatchObject({ dryRun: true, candidates: 4, updated: 3, unattributed: 1 });
    for (const id of [ids.first, ids.declared, ids.direct, ids.noPassage]) {
      expect(await stateOf(id)).toMatchObject({ channel: null, campaign: null, declared: false });
    }
    // Le rapport réel est identique au dry-run
    const real = await backfillAcquisitionChannels({ workspaceId: a.workspaceId });
    expect({ ...real, dryRun: true }).toEqual(dry);
  });

  it("idempotent : un second passage ne change rien", async () => {
    const ids = await scenario();
    await backfillAcquisitionChannels({ workspaceId: a.workspaceId });
    const snapshot = await Promise.all(Object.values(ids).map((id) => stateOf(id)));

    const second = await backfillAcquisitionChannels({ workspaceId: a.workspaceId });
    // Seul le contact sans passage reste candidat, et reste « Non attribué »
    expect(second).toMatchObject({ candidates: 1, updated: 0, unattributed: 1 });
    expect(await Promise.all(Object.values(ids).map((id) => stateOf(id)))).toEqual(snapshot);
  });

  it("lots : traite tous les candidats quelle que soit la taille du lot", async () => {
    const created: string[] = [];
    for (let i = 0; i < 7; i++) created.push(await quizContact(a, `lot-${i}`, [{ utm: { source: "fb" } }]));
    created.push(await quizContact(a, "lot-none", []));
    const report = await backfillAcquisitionChannels({ workspaceId: a.workspaceId, batchSize: 3 });
    expect(report).toMatchObject({ candidates: 8, updated: 7, unattributed: 1 });
    for (const id of created.slice(0, 7)) expect((await stateOf(id)).channel).toBe("facebook");
  });

  it("isolation : une exécution limitée à A ne touche jamais un contact de B", async () => {
    const inA = await quizContact(a, "iso-a", [{ utm: { source: "fb" } }]);
    const inB = await quizContact(b, "iso-b", [{ utm: { source: "instagram" } }]);

    const onlyA = await backfillAcquisitionChannels({ workspaceId: a.workspaceId });
    expect(onlyA.workspaces.map((w) => w.workspaceId)).toEqual([a.workspaceId]);
    expect((await stateOf(inA)).channel).toBe("facebook");
    expect((await stateOf(inB)).channel).toBeNull();

    const onlyB = await backfillAcquisitionChannels({ workspaceId: b.workspaceId });
    expect(onlyB).toMatchObject({ updated: 1 });
    expect((await stateOf(inB)).channel).toBe("instagram");
  });

  it("un passage d'un autre workspace n'est jamais utilisé (pas de croisement d'identifiants)", async () => {
    const inA = await quizContact(a, "cross-a", []);
    // Activité quiz_completed portant l'identifiant du contact de A mais rattachée au workspace B : impossible par FK composite
    await expect(addActivity(b, inA, "quiz_completed", { utm: { source: "tiktok" } }, new Date())).rejects.toBeTruthy();
    const report = await backfillAcquisitionChannels({ workspaceId: a.workspaceId });
    expect(report).toMatchObject({ updated: 0, unattributed: 1 });
    expect((await stateOf(inA)).channel).toBeNull();
    expect(
      await db
        .select({ id: interactions.id })
        .from(interactions)
        .where(and(eq(interactions.workspaceId, b.workspaceId), eq(interactions.contactId, inA))),
    ).toEqual([]);
  });
});
