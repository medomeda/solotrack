import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, contactTags, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { bulkAddTagSchema, bulkChangeStageSchema, bulkScopeSchema } from "@/server/schemas/contact-bulk";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

import { bulkAddTag, bulkChangeStage } from "./contact-bulk";
import { changeContactStage } from "./contacts";

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

let ws: TestWorkspace;

beforeEach(async () => {
  ws = await createTestWorkspace("bulk");
});
afterEach(cleanup);

const idsScope = (ids: string[]) => ({ kind: "ids" as const, ids });
const filterScope = (query: Record<string, unknown>, expectedCount: number): ReturnType<typeof bulkScopeSchema.parse> =>
  bulkScopeSchema.parse({ kind: "filter", query, expectedCount });

async function stageOf(contactId: string): Promise<string | null> {
  const [row] = await db.select({ s: contacts.pipelineStageId }).from(contacts).where(eq(contacts.id, contactId));
  return row?.s ?? null;
}

async function activitiesOf(contactId: string) {
  return db.select().from(interactions).where(eq(interactions.contactId, contactId));
}

async function hasTag(contactId: string, tagId: string): Promise<boolean> {
  const rows = await db
    .select()
    .from(contactTags)
    .where(and(eq(contactTags.contactId, contactId), eq(contactTags.tagId, tagId)));
  return rows.length === 1;
}

describe("schémas de portée", () => {
  it("ids : 1 à 200, dédoublonnés ; filtre : expectedCount entier >= 1", () => {
    expect(bulkScopeSchema.safeParse({ kind: "ids", ids: [] }).success).toBe(false);
    expect(bulkScopeSchema.safeParse({ kind: "ids", ids: ["x"] }).success).toBe(false);
    const many = Array.from({ length: 201 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    expect(bulkScopeSchema.safeParse({ kind: "ids", ids: many }).success).toBe(false);
    expect(bulkScopeSchema.safeParse({ kind: "ids", ids: many.slice(0, 200) }).success).toBe(true);
    expect(bulkScopeSchema.parse({ kind: "ids", ids: [UNKNOWN_ID, UNKNOWN_ID] })).toMatchObject({ ids: [UNKNOWN_ID] });
    expect(bulkScopeSchema.safeParse({ kind: "filter", query: {}, expectedCount: 0 }).success).toBe(false);
    expect(bulkScopeSchema.safeParse({ kind: "filter", query: {}, expectedCount: 1.5 }).success).toBe(false);
    expect(bulkScopeSchema.safeParse({ kind: "autre" }).success).toBe(false);
    // un ContactListQuery complet (tri, page) est accepté et ces champs sont ignorés
    const parsed = bulkScopeSchema.parse({
      kind: "filter",
      query: { sort: "name", page: 3, q: "a" },
      expectedCount: 2,
    });
    expect(parsed.kind === "filter" && "page" in parsed.query).toBe(false);
    expect(bulkAddTagSchema.safeParse({ tagId: "x", scope: idsScope([UNKNOWN_ID]) }).success).toBe(false);
    expect(bulkChangeStageSchema.safeParse({ stageId: UNKNOWN_ID, scope: idsScope([UNKNOWN_ID]) }).success).toBe(true);
  });
});

describe("bulkAddTag", () => {
  it("sélection : ajoute l'étiquette, ignore ceux qui l'ont déjà (skipped), une Activité tag_added par contact modifié", async () => {
    const tagId = ws.tagIds[0] ?? "";
    const a = await insertTestContact(ws);
    const b = await insertTestContact(ws);
    const c = await insertTestContact(ws);
    await db.insert(contactTags).values({ workspaceId: ws.workspaceId, contactId: b.id, tagId });

    const result = await bulkAddTag(ws.ctx(), { tagId, scope: idsScope([a.id, b.id, c.id]) });
    expect(result).toEqual({ success: true, data: { affected: 2, skipped: 1 } });
    for (const id of [a.id, b.id, c.id]) expect(await hasTag(id, tagId)).toBe(true);
    const tagActs = async (id: string) => (await activitiesOf(id)).filter((x) => x.type === "tag_added");
    expect(await tagActs(a.id)).toHaveLength(1);
    expect(await tagActs(a.id)).toMatchObject([{ metadata: { tagId, tagName: "Chaud" }, createdBy: ws.userId }]);
    expect(await tagActs(c.id)).toHaveLength(1);
    // b avait déjà l'étiquette : aucune Activité
    expect(await tagActs(b.id)).toHaveLength(0);

    // Deuxième passage : tout est déjà à jour
    expect(await bulkAddTag(ws.ctx(), { tagId, scope: idsScope([a.id, b.id, c.id]) })).toEqual({
      success: true,
      data: { affected: 0, skipped: 3 },
    });
  });

  it("n'écrit aucune Activité hors workspace ni quand l'opération échoue", async () => {
    const other = await createTestWorkspace("bulk-other");
    const foreign = await insertTestContact(other);
    const mine = await insertTestContact(ws);
    // étiquette du workspace A, contact du workspace B : rien ne se passe
    expect(await bulkAddTag(ws.ctx(), { tagId: ws.tagIds[0] ?? "", scope: idsScope([foreign.id]) })).toMatchObject({
      success: false,
      code: "NOT_FOUND",
    });
    // étiquette du workspace B, contact du workspace A
    expect(await bulkAddTag(ws.ctx(), { tagId: other.tagIds[0] ?? "", scope: idsScope([mine.id]) })).toMatchObject({
      success: false,
      code: "NOT_FOUND",
    });
    expect(await activitiesOf(foreign.id)).toHaveLength(0);
    expect(await activitiesOf(mine.id)).toHaveLength(0);
  });

  it("filtre : agit sur tous les contacts correspondants quand expectedCount est exact", async () => {
    await insertTestContact(ws, { stageId: ws.stageIds[1] });
    await insertTestContact(ws, { stageId: ws.stageIds[1] });
    const outside = await insertTestContact(ws, { stageId: ws.stageIds[0] });
    const tagId = ws.tagIds[1] ?? "";

    const result = await bulkAddTag(ws.ctx(), {
      tagId,
      scope: filterScope({ stageIds: [ws.stageIds[1]] }, 2),
    });
    expect(result).toEqual({ success: true, data: { affected: 2, skipped: 0 } });
    expect(await hasTag(outside.id, tagId)).toBe(false);
  });

  it("filtre : expectedCount erroné -> VALIDATION (demande de recharger), rien n'est écrit", async () => {
    await insertTestContact(ws);
    await insertTestContact(ws);
    const tagId = ws.tagIds[0] ?? "";
    const result = await bulkAddTag(ws.ctx(), { tagId, scope: filterScope({}, 5) });
    expect(result).toMatchObject({ success: false, code: "VALIDATION", details: { currentCount: 2 } });
    if (!result.success) expect(result.error).toMatch(/rechargez/i);
    expect(await db.select().from(contactTags).where(eq(contactTags.workspaceId, ws.workspaceId))).toHaveLength(0);
  });

  it("étiquette inconnue -> NOT_FOUND ; sélection sans aucun contact du workspace -> NOT_FOUND", async () => {
    const a = await insertTestContact(ws);
    expect(await bulkAddTag(ws.ctx(), { tagId: UNKNOWN_ID, scope: idsScope([a.id]) })).toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await bulkAddTag(ws.ctx(), { tagId: ws.tagIds[0] ?? "", scope: idsScope([UNKNOWN_ID]) })).toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("plafond de 10 000 contacts : refus clair sans écriture", async () => {
    const rows = Array.from({ length: 10_001 }, (_, i) => ({
      workspaceId: ws.workspaceId,
      email: `bulk-${i}@test.invalid`,
    }));
    for (let i = 0; i < rows.length; i += 2000) await db.insert(contacts).values(rows.slice(i, i + 2000));

    const result = await bulkAddTag(ws.ctx(), { tagId: ws.tagIds[0] ?? "", scope: filterScope({}, 10_001) });
    expect(result).toMatchObject({ success: false, code: "VALIDATION", details: { currentCount: 10_001 } });
    if (!result.success) expect(result.error).toMatch(/10\s?000/);
    expect(await db.select().from(contactTags).where(eq(contactTags.workspaceId, ws.workspaceId))).toHaveLength(0);
  }, 60_000);

  it("exactement 10 000 contacts : accepté", async () => {
    const rows = Array.from({ length: 10_000 }, (_, i) => ({
      workspaceId: ws.workspaceId,
      email: `bulk-${i}@test.invalid`,
    }));
    for (let i = 0; i < rows.length; i += 2000) await db.insert(contacts).values(rows.slice(i, i + 2000));
    const result = await bulkAddTag(ws.ctx(), { tagId: ws.tagIds[0] ?? "", scope: filterScope({}, 10_000) });
    expect(result).toEqual({ success: true, data: { affected: 10_000, skipped: 0 } });
  }, 60_000);
});

describe("bulkChangeStage", () => {
  it("sélection : change l'étape, une Activité par contact réellement modifié, skipped pour les autres", async () => {
    const [from, target] = [ws.stageIds[0] ?? "", ws.stageIds[2] ?? ""];
    const a = await insertTestContact(ws, { stageId: from });
    const b = await insertTestContact(ws, { stageId: target });
    const c = await insertTestContact(ws, { stageId: null });

    const result = await bulkChangeStage(ws.ctx(), { stageId: target, scope: idsScope([a.id, b.id, c.id]) });
    expect(result).toEqual({ success: true, data: { affected: 2, skipped: 1 } });
    for (const id of [a.id, b.id, c.id]) expect(await stageOf(id)).toBe(target);

    expect(await activitiesOf(a.id)).toHaveLength(1);
    expect(await activitiesOf(b.id)).toHaveLength(0);
    const [fromNull] = await activitiesOf(c.id);
    expect(fromNull).toMatchObject({
      type: "stage_changed",
      createdBy: ws.userId,
      workspaceId: ws.workspaceId,
      metadata: { fromStageId: null, toStageId: target, fromStageName: null, toStageName: "Qualifié" },
    });
  });

  it("même format d'Activité que le changement unitaire", async () => {
    const [from, target] = [ws.stageIds[0] ?? "", ws.stageIds[3] ?? ""];
    const unit = await insertTestContact(ws, { stageId: from });
    const grouped = await insertTestContact(ws, { stageId: from });
    await changeContactStage(ws.ctx(), unit.id, target);
    await bulkChangeStage(ws.ctx(), { stageId: target, scope: idsScope([grouped.id]) });

    const [a] = await activitiesOf(unit.id);
    const [b] = await activitiesOf(grouped.id);
    expect(b?.type).toBe(a?.type);
    expect(b?.metadata).toEqual(a?.metadata);
    expect(b?.createdBy).toBe(a?.createdBy);
  });

  it("filtre : agit sur le résultat du filtre et met à jour updatedAt", async () => {
    const target = ws.stageIds[4] ?? "";
    const a = await insertTestContact(ws, { stageId: ws.stageIds[0] });
    const b = await insertTestContact(ws, { stageId: ws.stageIds[0], email: "special@test.invalid" });
    const before = (await db.select().from(contacts).where(eq(contacts.id, b.id)))[0]?.updatedAt;

    const result = await bulkChangeStage(ws.ctx(), { stageId: target, scope: filterScope({ q: "special" }, 1) });
    expect(result).toEqual({ success: true, data: { affected: 1, skipped: 0 } });
    expect(await stageOf(b.id)).toBe(target);
    expect(await stageOf(a.id)).toBe(ws.stageIds[0]);
    const after = (await db.select().from(contacts).where(eq(contacts.id, b.id)))[0]?.updatedAt;
    expect(after && before && after.getTime() >= before.getTime()).toBe(true);
    expect(await activitiesOf(a.id)).toHaveLength(0);
  });

  it("filtre : expectedCount erroné -> VALIDATION, aucune modification ni Activité", async () => {
    const a = await insertTestContact(ws, { stageId: ws.stageIds[0] });
    const result = await bulkChangeStage(ws.ctx(), { stageId: ws.stageIds[1] ?? "", scope: filterScope({}, 2) });
    expect(result).toMatchObject({ success: false, code: "VALIDATION" });
    expect(await stageOf(a.id)).toBe(ws.stageIds[0]);
    expect(await activitiesOf(a.id)).toHaveLength(0);
  });

  it("filtre : tout est déjà à l'étape cible -> affected 0, skipped N", async () => {
    await insertTestContact(ws, { stageId: ws.stageIds[1] });
    await insertTestContact(ws, { stageId: ws.stageIds[1] });
    const result = await bulkChangeStage(ws.ctx(), { stageId: ws.stageIds[1] ?? "", scope: filterScope({}, 2) });
    expect(result).toEqual({ success: true, data: { affected: 0, skipped: 2 } });
  });

  it("étape inconnue -> NOT_FOUND", async () => {
    const a = await insertTestContact(ws);
    expect(await bulkChangeStage(ws.ctx(), { stageId: UNKNOWN_ID, scope: idsScope([a.id]) })).toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("plafond : plus de 10 000 contacts -> refus", async () => {
    const rows = Array.from({ length: 10_001 }, (_, i) => ({
      workspaceId: ws.workspaceId,
      email: `cap-${i}@test.invalid`,
    }));
    for (let i = 0; i < rows.length; i += 2000) await db.insert(contacts).values(rows.slice(i, i + 2000));
    expect(
      await bulkChangeStage(ws.ctx(), { stageId: ws.stageIds[0] ?? "", scope: filterScope({}, 10_001) }),
    ).toMatchObject({ success: false, code: "VALIDATION" });
  }, 60_000);
});
