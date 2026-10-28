import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, contactTags, interactions, tags } from "@/db/schema";
import { db } from "@/lib/db";
import { TAG_PALETTE } from "@/lib/tag-palette";
import { createTagSchema, updateTagSchema } from "@/server/schemas/tags";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

import { createTag, deleteTag, listTagsWithCount, updateTag } from "./tags";

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

let ws: TestWorkspace;

beforeEach(async () => {
  ws = await createTestWorkspace("tags");
});
afterEach(cleanup);

describe("schémas", () => {
  it("nom rogné, 1 à 50 caractères ; couleur hexadécimale normalisée", () => {
    expect(createTagSchema.parse({ name: "  VIP  " })).toEqual({ name: "VIP" });
    expect(createTagSchema.parse({ name: "x", color: "#ABCDEF" }).color).toBe("#abcdef");
    expect(createTagSchema.safeParse({ name: "   " }).success).toBe(false);
    expect(createTagSchema.safeParse({ name: "x".repeat(51) }).success).toBe(false);
    expect(createTagSchema.safeParse({ name: "x".repeat(50) }).success).toBe(true);
    expect(createTagSchema.safeParse({ name: "x", color: "rouge" }).success).toBe(false);
    expect(createTagSchema.safeParse({ name: "x", workspaceId: UNKNOWN_ID }).success).toBe(false);
    expect(updateTagSchema.safeParse({ id: UNKNOWN_ID }).success).toBe(false);
    expect(updateTagSchema.safeParse({ id: UNKNOWN_ID, color: "#000000" }).success).toBe(true);
  });
});

describe("listTagsWithCount", () => {
  it("nom, couleur et nombre de contacts, par ordre alphabétique", async () => {
    const { id } = await insertTestContact(ws);
    const other = await insertTestContact(ws);
    await db.insert(contactTags).values([
      { workspaceId: ws.workspaceId, contactId: id, tagId: ws.tagIds[0] ?? "" },
      { workspaceId: ws.workspaceId, contactId: other.id, tagId: ws.tagIds[0] ?? "" },
      { workspaceId: ws.workspaceId, contactId: id, tagId: ws.tagIds[1] ?? "" },
    ]);
    const list = await listTagsWithCount(ws.ctx());
    expect(list.map((t) => [t.name, t.contactCount])).toEqual([
      ["Chaud", 2],
      ["Froid", 1],
      ["Tiède", 0],
    ]);
    expect(list[0]?.color).toMatch(/^#[0-9a-f]{6}$/i);
  });
});

describe("createTag", () => {
  it("crée avec la couleur fournie", async () => {
    const result = await createTag(ws.ctx(), createTagSchema.parse({ name: " VIP ", color: "#112233" }));
    expect(result).toMatchObject({ success: true, data: { name: "VIP", color: "#112233" } });
  });

  it("sans couleur : une teinte de la palette", async () => {
    const result = await createTag(ws.ctx(), createTagSchema.parse({ name: "Nouvelle" }));
    expect(result.success).toBe(true);
    if (result.success) expect(TAG_PALETTE.map((p) => p.hex)).toContain(result.data.color);
  });

  it("doublon insensible à la casse -> NAME_TAKEN", async () => {
    expect(await createTag(ws.ctx(), createTagSchema.parse({ name: "chaud" }))).toMatchObject({
      success: false,
      code: "NAME_TAKEN",
    });
    expect(await createTag(ws.ctx(), createTagSchema.parse({ name: "TIÈDE" }))).toMatchObject({
      code: "NAME_TAKEN",
    });
    expect((await listTagsWithCount(ws.ctx())).length).toBe(3);
  });
});

describe("updateTag", () => {
  it("renomme et change la couleur, ensemble ou séparément", async () => {
    const id = ws.tagIds[0] ?? "";
    expect(await updateTag(ws.ctx(), { id, name: "Brûlant" })).toMatchObject({
      success: true,
      data: { id, name: "Brûlant" },
    });
    expect(await updateTag(ws.ctx(), { id, color: "#010203" })).toMatchObject({
      success: true,
      data: { name: "Brûlant", color: "#010203" },
    });
  });

  it("changer seulement la casse de son propre nom est permis", async () => {
    const id = ws.tagIds[0] ?? "";
    expect(await updateTag(ws.ctx(), { id, name: "CHAUD" })).toMatchObject({ success: true, data: { name: "CHAUD" } });
  });

  it("nom déjà pris (autre casse) -> NAME_TAKEN, rien ne change", async () => {
    const result = await updateTag(ws.ctx(), { id: ws.tagIds[0] ?? "", name: "froid" });
    expect(result).toMatchObject({ success: false, code: "NAME_TAKEN" });
    const [row] = await db
      .select()
      .from(tags)
      .where(eq(tags.id, ws.tagIds[0] ?? ""));
    expect(row?.name).toBe("Chaud");
  });

  it("identifiant inconnu -> NOT_FOUND", async () => {
    expect(await updateTag(ws.ctx(), { id: UNKNOWN_ID, name: "x" })).toMatchObject({ code: "NOT_FOUND" });
  });
});

describe("deleteTag", () => {
  it("retire seulement les liaisons, garde les contacts, renvoie le compteur, sans Activité", async () => {
    const first = await insertTestContact(ws);
    const second = await insertTestContact(ws);
    const tagId = ws.tagIds[0] ?? "";
    await db.insert(contactTags).values([
      { workspaceId: ws.workspaceId, contactId: first.id, tagId },
      { workspaceId: ws.workspaceId, contactId: second.id, tagId },
      { workspaceId: ws.workspaceId, contactId: second.id, tagId: ws.tagIds[1] ?? "" },
    ]);

    const result = await deleteTag(ws.ctx(), tagId);
    expect(result).toEqual({ success: true, data: { id: tagId, removedLinks: 2 } });

    expect(await db.select().from(tags).where(eq(tags.id, tagId))).toHaveLength(0);
    expect(await db.select().from(contacts).where(eq(contacts.workspaceId, ws.workspaceId))).toHaveLength(2);
    expect(await db.select().from(contactTags).where(eq(contactTags.workspaceId, ws.workspaceId))).toHaveLength(1);
    expect(await db.select().from(interactions).where(eq(interactions.workspaceId, ws.workspaceId))).toHaveLength(0);
  });

  it("étiquette sans contact : 0 liaison retirée ; inconnue : NOT_FOUND", async () => {
    expect(await deleteTag(ws.ctx(), ws.tagIds[2] ?? "")).toMatchObject({ success: true, data: { removedLinks: 0 } });
    expect(await deleteTag(ws.ctx(), UNKNOWN_ID)).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await deleteTag(ws.ctx(), ws.tagIds[2] ?? "")).toMatchObject({ code: "NOT_FOUND" });
  });

  it("le nom d'une étiquette supprimée est de nouveau disponible", async () => {
    await deleteTag(ws.ctx(), ws.tagIds[0] ?? "");
    expect(await createTag(ws.ctx(), createTagSchema.parse({ name: "Chaud" }))).toMatchObject({ success: true });
    const rows = await db
      .select()
      .from(tags)
      .where(and(eq(tags.workspaceId, ws.workspaceId), eq(tags.name, "Chaud")));
    expect(rows).toHaveLength(1);
  });
});
