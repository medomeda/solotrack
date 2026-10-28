// Isolation inter-workspace de l'épic 1.4 : liste filtrée, export filtré, étiquettes, actions groupées.
// Un workspace A ne lit ni ne modifie rien de B, même en envoyant des identifiants de B.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, contactTags, interactions, tags } from "@/db/schema";
import { db } from "@/lib/db";
import { bulkScopeSchema } from "@/server/schemas/contact-bulk";
import { DEFAULT_CONTACT_LIST_QUERY } from "@/server/schemas/contact-filters";
import { createTagSchema } from "@/server/schemas/tags";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

import { bulkAddTag, bulkChangeStage } from "./contact-bulk";
import { exportContacts } from "./contact-export";
import { listContacts } from "./contacts";
import { createTag, deleteTag, listTagsWithCount, updateTag } from "./tags";

let a: TestWorkspace;
let b: TestWorkspace;
let contactA: string;
let contactB: string;

beforeEach(async () => {
  a = await createTestWorkspace("a");
  b = await createTestWorkspace("b");
  contactA = (await insertTestContact(a, { email: "commun-a@test.invalid", stageId: a.stageIds[0] })).id;
  contactB = (await insertTestContact(b, { email: "commun-b@test.invalid", stageId: b.stageIds[0] })).id;
  await db.insert(contactTags).values({ workspaceId: b.workspaceId, contactId: contactB, tagId: b.tagIds[0] ?? "" });
});
afterEach(cleanup);

const list = (ws: TestWorkspace, overrides: Partial<typeof DEFAULT_CONTACT_LIST_QUERY>) =>
  listContacts(ws.ctx(), { ...DEFAULT_CONTACT_LIST_QUERY, ...overrides });

describe("liste filtrée", () => {
  it("la recherche ne voit que le workspace courant", async () => {
    const result = await list(a, { q: "commun" });
    expect(result.items.map((i) => i.id)).toEqual([contactA]);
  });

  it("des identifiants d'étape, d'origine et d'étiquette de B filtrent A sans rien renvoyer ni fuiter", async () => {
    expect((await list(a, { stageIds: [b.stageIds[0] ?? ""] })).total).toBe(0);
    expect((await list(a, { sourceIds: [b.sourceId] })).total).toBe(0);
    expect((await list(a, { tagIds: [b.tagIds[0] ?? ""] })).total).toBe(0);
    // et le même filtre dans B renvoie bien son contact
    expect((await list(b, { tagIds: [b.tagIds[0] ?? ""] })).items.map((i) => i.id)).toEqual([contactB]);
  });

  it("« sans étiquette » ne compte pas les contacts de B", async () => {
    const result = await list(a, { noTag: true });
    expect(result.items.map((i) => i.id)).toEqual([contactA]);
  });
});

describe("export filtré", () => {
  it("n'exporte que les contacts du workspace, filtre d'un autre workspace inclus", async () => {
    const own = await exportContacts(a.ctx(), { filter: { ...DEFAULT_CONTACT_LIST_QUERY, q: "commun" } });
    expect(own.success && own.data.count).toBe(1);
    expect(own.success && own.data.csv).toContain("commun-a@test.invalid");
    expect(own.success && own.data.csv).not.toContain("commun-b@test.invalid");

    const foreignTag = await exportContacts(a.ctx(), {
      filter: { ...DEFAULT_CONTACT_LIST_QUERY, tagIds: [b.tagIds[0] ?? ""] },
    });
    expect(foreignTag).toMatchObject({ success: true, data: { count: 0 } });
  });
});

describe("gestion des étiquettes", () => {
  it("liste, renommage, suppression : uniquement dans son workspace", async () => {
    expect((await listTagsWithCount(a.ctx())).some((t) => b.tagIds.includes(t.id))).toBe(false);
    const counts = await listTagsWithCount(a.ctx());
    expect(counts.every((t) => t.contactCount === 0)).toBe(true);

    expect(await updateTag(a.ctx(), { id: b.tagIds[0] ?? "", name: "Piratée" })).toMatchObject({ code: "NOT_FOUND" });
    expect(await deleteTag(a.ctx(), b.tagIds[0] ?? "")).toMatchObject({ code: "NOT_FOUND" });

    const [still] = await db
      .select()
      .from(tags)
      .where(eq(tags.id, b.tagIds[0] ?? ""));
    expect(still?.name).toBe("Chaud");
    expect(await db.select().from(contactTags).where(eq(contactTags.workspaceId, b.workspaceId))).toHaveLength(1);
  });

  it("l'unicité des noms est par workspace : A peut créer un nom déjà présent chez B", async () => {
    await createTag(b.ctx(), createTagSchema.parse({ name: "Exclusif" }));
    expect(await createTag(a.ctx(), createTagSchema.parse({ name: "exclusif" }))).toMatchObject({ success: true });
  });
});

describe("actions groupées", () => {
  const ids = (list: string[]) => bulkScopeSchema.parse({ kind: "ids", ids: list });

  it("étiquette de B envoyée depuis A -> NOT_FOUND, contacts de B intacts", async () => {
    const result = await bulkAddTag(a.ctx(), { tagId: b.tagIds[1] ?? "", scope: ids([contactA, contactB]) });
    expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await db.select().from(contactTags).where(eq(contactTags.contactId, contactB))).toHaveLength(1);
  });

  it("identifiants de B mêlés à ceux de A : seul A est touché, B ne bouge pas", async () => {
    const result = await bulkAddTag(a.ctx(), { tagId: a.tagIds[1] ?? "", scope: ids([contactA, contactB]) });
    expect(result).toEqual({ success: true, data: { affected: 1, skipped: 0 } });
    expect(await db.select().from(contactTags).where(eq(contactTags.contactId, contactB))).toHaveLength(1);

    const stage = await bulkChangeStage(a.ctx(), { stageId: a.stageIds[2] ?? "", scope: ids([contactA, contactB]) });
    expect(stage).toEqual({ success: true, data: { affected: 1, skipped: 0 } });
    const [rowB] = await db.select().from(contacts).where(eq(contacts.id, contactB));
    expect(rowB?.pipelineStageId).toBe(b.stageIds[0]);
    expect(await db.select().from(interactions).where(eq(interactions.contactId, contactB))).toHaveLength(0);
  });

  it("uniquement des identifiants de B -> NOT_FOUND, indiscernable d'identifiants inexistants", async () => {
    const foreign = await bulkChangeStage(a.ctx(), { stageId: a.stageIds[2] ?? "", scope: ids([contactB]) });
    const missing = await bulkChangeStage(a.ctx(), {
      stageId: a.stageIds[2] ?? "",
      scope: ids(["00000000-0000-4000-8000-000000000000"]),
    });
    expect(foreign).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(foreign).toStrictEqual(missing);
  });

  it("étape de B envoyée depuis A -> NOT_FOUND", async () => {
    expect(await bulkChangeStage(a.ctx(), { stageId: b.stageIds[1] ?? "", scope: ids([contactA]) })).toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("portée filtre : ne compte ni ne touche les contacts de B", async () => {
    const scope = bulkScopeSchema.parse({ kind: "filter", query: {}, expectedCount: 1 });
    expect(await bulkChangeStage(a.ctx(), { stageId: a.stageIds[3] ?? "", scope })).toEqual({
      success: true,
      data: { affected: 1, skipped: 0 },
    });
    const [rowB] = await db.select().from(contacts).where(eq(contacts.id, contactB));
    expect(rowB?.pipelineStageId).toBe(b.stageIds[0]);

    // Un filtre portant sur l'étiquette de B ne trouve rien chez A : le nombre attendu (1) est refusé
    const foreign = bulkScopeSchema.parse({ kind: "filter", query: { tagIds: [b.tagIds[0]] }, expectedCount: 1 });
    expect(await bulkAddTag(a.ctx(), { tagId: a.tagIds[0] ?? "", scope: foreign })).toMatchObject({
      code: "VALIDATION",
      details: { currentCount: 0 },
    });
  });
});
