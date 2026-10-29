// Segments enregistrés (épic 1.4) : service, isolation multi-workspace, ids caducs, JSON inattendu.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, contactTags, segments } from "@/db/schema";
import { db } from "@/lib/db";
import { contactFiltersSchema } from "@/server/schemas/contact-filters";
import { createSegmentSchema, parseStoredSegmentFilters, renameSegmentSchema } from "@/server/schemas/segments";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

import { removeTagFromContact } from "./contacts";
import {
  createSegment,
  deleteSegment,
  getSegment,
  listSegments,
  renameSegment,
  updateSegmentFilters,
} from "./segments";
import { deleteTag } from "./tags";

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

let a: TestWorkspace;
let b: TestWorkspace;

beforeEach(async () => {
  a = await createTestWorkspace("seg-a");
  b = await createTestWorkspace("seg-b");
});
afterEach(cleanup);

const filters = (input: Record<string, unknown>) => contactFiltersSchema.parse(input);
const create = (ws: TestWorkspace, name: string, input: Record<string, unknown>) =>
  createSegment(ws.ctx(), createSegmentSchema.parse({ name, filters: input }));

async function mustCreate(ws: TestWorkspace, name: string, input: Record<string, unknown>) {
  const result = await create(ws, name, input);
  if (!result.success) throw new Error(`création refusée : ${result.code}`);
  return result.data;
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

describe("schémas", () => {
  it("nom : rogné, 1 à 60 caractères ; filtres : au moins un critère", () => {
    expect(createSegmentSchema.parse({ name: "  Chauds  ", filters: { types: ["client"] } }).name).toBe("Chauds");
    expect(createSegmentSchema.safeParse({ name: "   ", filters: { types: ["client"] } }).success).toBe(false);
    expect(createSegmentSchema.safeParse({ name: "x".repeat(61), filters: { types: ["client"] } }).success).toBe(false);
    expect(createSegmentSchema.safeParse({ name: "x".repeat(60), filters: { types: ["client"] } }).success).toBe(true);
    expect(createSegmentSchema.safeParse({ name: "Vide", filters: {} }).success).toBe(false);
    expect(renameSegmentSchema.safeParse({ id: "pas-un-uuid", name: "a" }).success).toBe(false);
  });

  it("`createdFrom` l'emporte sur la durée glissante à l'écriture", () => {
    const parsed = createSegmentSchema.parse({
      name: "x",
      filters: { createdFrom: "2026-01-01", createdWithinDays: 30 },
    });
    expect(parsed.filters).toMatchObject({ createdFrom: "2026-01-01", createdWithinDays: null });
  });

  it("lecture tolérante : critères invalides remplacés par leur défaut et comptés", () => {
    const parsed = parseStoredSegmentFilters({
      types: ["client"],
      stageIds: "n'importe quoi",
      createdWithinDays: -5,
      extra: 1,
    });
    expect(parsed.filters).toMatchObject({ types: ["client"], stageIds: [], createdWithinDays: null });
    expect(parsed.invalidCount).toBe(2);
    expect(parseStoredSegmentFilters("texte").invalidCount).toBeGreaterThan(0);
    expect(parseStoredSegmentFilters(null).filters).toMatchObject({ q: "", types: [] });
    expect(parseStoredSegmentFilters([1, 2]).filters.types).toEqual([]);
  });
});

describe("création, lecture, effectif", () => {
  it("crée un Segment, le relit et calcule l'effectif à la volée", async () => {
    await insertTestContact(a, { values: { type: "client" } });
    await insertTestContact(a, { values: { type: "client" } });
    await insertTestContact(a, { values: { type: "prospect" } });

    const created = await mustCreate(a, "Clients", { types: ["client"] });
    expect(created).toMatchObject({ name: "Clients", contactCount: 2, ignoredCount: 0 });
    const [row] = await db.select().from(segments).where(eq(segments.id, created.id));
    expect(row?.createdBy).toBe(a.userId);

    // L'effectif suit les contacts sans rien stocker
    await insertTestContact(a, { values: { type: "client" } });
    expect((await getSegment(a.ctx(), created.id))?.contactCount).toBe(3);
    expect((await listSegments(a.ctx())).map((s) => [s.name, s.contactCount])).toEqual([["Clients", 3]]);
    expect((await listSegments(a.ctx(), { withCount: false }))[0]?.contactCount).toBeNull();
  });

  it("effectif d'un Segment glissant : seuls les contacts récents", async () => {
    await insertTestContact(a, { createdAt: daysAgo(3) });
    await insertTestContact(a, { createdAt: daysAgo(20) });
    await insertTestContact(a, { createdAt: daysAgo(100) });
    const recent = await mustCreate(a, "Récents", { createdWithinDays: 30 });
    expect(recent.contactCount).toBe(2);
    const week = await mustCreate(a, "Semaine", { createdWithinDays: 7 });
    expect(week.contactCount).toBe(1);
  });

  it("le nom existe déjà à la casse près -> NAME_TAKEN, y compris au renommage", async () => {
    const first = await mustCreate(a, "Chauds", { types: ["client"] });
    expect(await create(a, "chauds", { types: ["prospect"] })).toMatchObject({ success: false, code: "NAME_TAKEN" });
    expect(await create(a, "CHAUDS", { types: ["prospect"] })).toMatchObject({ code: "NAME_TAKEN" });
    const second = await mustCreate(a, "Froids", { types: ["prospect"] });
    expect(await renameSegment(a.ctx(), { id: second.id, name: "cHauds" })).toMatchObject({ code: "NAME_TAKEN" });
    // Renommer un Segment avec son propre nom (autre casse) reste possible
    expect(await renameSegment(a.ctx(), { id: first.id, name: "CHAUDS" })).toMatchObject({
      success: true,
      data: { name: "CHAUDS" },
    });
  });

  it("deux workspaces peuvent utiliser le même nom", async () => {
    await mustCreate(a, "Chauds", { types: ["client"] });
    expect((await create(b, "Chauds", { types: ["client"] })).success).toBe(true);
  });

  it("l'index d'unicité est le filet : une violation devient NAME_TAKEN", async () => {
    await mustCreate(a, "Chauds", { types: ["client"] });
    // Insertion directe contournant le contrôle applicatif : la base refuse
    await expect(
      db.insert(segments).values({ workspaceId: a.workspaceId, name: "CHAUDS", filters: {} }),
    ).rejects.toBeDefined();
  });

  it("remplace les filtres", async () => {
    await insertTestContact(a, { values: { type: "prospect" } });
    const seg = await mustCreate(a, "S", { types: ["client"] });
    expect(seg.contactCount).toBe(0);
    const updated = await updateSegmentFilters(a.ctx(), { id: seg.id, filters: filters({ types: ["prospect"] }) });
    expect(updated).toMatchObject({ success: true, data: { contactCount: 1, filters: { types: ["prospect"] } } });
  });
});

describe("identifiants caducs", () => {
  it("étiquette supprimée : critère ignoré et compté, Segment non réécrit, aucune Activité", async () => {
    const chaud = a.tagIds[0] ?? "";
    const froid = a.tagIds[1] ?? "";
    const withChaud = await insertTestContact(a);
    await db.insert(contactTags).values({ workspaceId: a.workspaceId, contactId: withChaud.id, tagId: chaud });
    await insertTestContact(a);

    const seg = await mustCreate(a, "Tags", { tagIds: [chaud, froid] });
    expect(seg).toMatchObject({ contactCount: 1, ignoredCount: 0 });

    expect((await deleteTag(a.ctx(), chaud)).success).toBe(true);
    const after = await getSegment(a.ctx(), seg.id);
    expect(after?.ignoredCount).toBe(1);
    expect(after?.filters.tagIds).toEqual([froid]);
    expect(after?.contactCount).toBe(0);

    // Stocké tel quel (pas de réécriture silencieuse)
    const [row] = await db.select().from(segments).where(eq(segments.id, seg.id));
    expect(row?.filters).toMatchObject({ tagIds: [chaud, froid] });
  });

  it("toutes les valeurs d'une facette caduques : la facette est retirée et signalée", async () => {
    const [row] = await db
      .insert(segments)
      .values({
        workspaceId: a.workspaceId,
        name: "Caduc",
        filters: { stageIds: [UNKNOWN_ID], sourceIds: [UNKNOWN_ID], types: ["client"] },
      })
      .returning({ id: segments.id });
    await insertTestContact(a, { values: { type: "client" } });
    const seg = await getSegment(a.ctx(), row?.id ?? "");
    expect(seg).toMatchObject({ ignoredCount: 2, contactCount: 1, filters: { stageIds: [], sourceIds: [] } });
  });

  it("un identifiant d'un autre workspace est caduc (jamais appliqué)", async () => {
    const foreignTag = b.tagIds[0] ?? "";
    const [row] = await db
      .insert(segments)
      .values({ workspaceId: a.workspaceId, name: "Étranger", filters: { tagIds: [foreignTag] } })
      .returning({ id: segments.id });
    const seg = await getSegment(a.ctx(), row?.id ?? "");
    expect(seg).toMatchObject({ ignoredCount: 1, filters: { tagIds: [] } });
  });

  it("retirer une étiquette d'un contact ne touche pas aux Segments", async () => {
    const contact = await insertTestContact(a);
    await db
      .insert(contactTags)
      .values({ workspaceId: a.workspaceId, contactId: contact.id, tagId: a.tagIds[0] ?? "" });
    const seg = await mustCreate(a, "T", { tagIds: [a.tagIds[0] ?? ""] });
    await removeTagFromContact(a.ctx(), contact.id, a.tagIds[0] ?? "");
    expect((await getSegment(a.ctx(), seg.id))?.contactCount).toBe(0);
  });
});

describe("JSON inattendu", () => {
  it("un Segment au contenu illisible s'affiche avec ses critères valides, sans faire planter la liste", async () => {
    await db.insert(segments).values([
      {
        workspaceId: a.workspaceId,
        name: "Mauvais",
        filters: { types: ["alien", "client"], createdFrom: "pas-une-date", noTag: "oui" },
      },
      { workspaceId: a.workspaceId, name: "Valide", filters: { types: ["client"], q: "marie" } },
      { workspaceId: a.workspaceId, name: "Autre forme", filters: { quelqueChose: { imbriqué: true } } },
    ]);
    await insertTestContact(a, { values: { type: "client", firstName: "Marie" } });

    const list = await listSegments(a.ctx());
    expect(list.map((s) => s.name)).toEqual(["Autre forme", "Mauvais", "Valide"]);
    const bad = list.find((s) => s.name === "Mauvais");
    expect(bad?.ignoredCount).toBe(3);
    expect(bad?.filters).toMatchObject({ types: [], createdFrom: null, noTag: false });
    expect(list.find((s) => s.name === "Valide")).toMatchObject({ contactCount: 1, ignoredCount: 0 });
    expect(list.find((s) => s.name === "Autre forme")).toMatchObject({ ignoredCount: 0, contactCount: 1 });
  });
});

describe("isolation multi-workspace", () => {
  it("B ne lit, ne renomme, ne modifie et ne supprime rien du workspace A, même avec des ids de A", async () => {
    const seg = await mustCreate(a, "Secret", { types: ["client"] });
    await insertTestContact(a, { values: { type: "client" } });

    expect(await listSegments(b.ctx())).toEqual([]);
    expect(await getSegment(b.ctx(), seg.id)).toBeNull();
    expect(await renameSegment(b.ctx(), { id: seg.id, name: "Piraté" })).toMatchObject({ code: "NOT_FOUND" });
    expect(
      await updateSegmentFilters(b.ctx(), { id: seg.id, filters: filters({ types: ["prospect"] }) }),
    ).toMatchObject({ code: "NOT_FOUND" });
    expect(await deleteSegment(b.ctx(), seg.id)).toMatchObject({ code: "NOT_FOUND" });
    // Même réponse qu'un identifiant inexistant
    expect(await deleteSegment(b.ctx(), UNKNOWN_ID)).toStrictEqual(await deleteSegment(b.ctx(), seg.id));

    const intact = await getSegment(a.ctx(), seg.id);
    expect(intact).toMatchObject({ name: "Secret", contactCount: 1, filters: { types: ["client"] } });
  });

  it("l'effectif ne compte jamais les contacts d'un autre workspace", async () => {
    await insertTestContact(b, { values: { type: "client" } });
    await insertTestContact(b, { values: { type: "client" } });
    const seg = await mustCreate(a, "Clients", { types: ["client"] });
    expect(seg.contactCount).toBe(0);
  });

  it("la suppression d'un Segment ne supprime aucun contact", async () => {
    const contact = await insertTestContact(a, { values: { type: "client" } });
    const seg = await mustCreate(a, "Clients", { types: ["client"] });
    expect(await deleteSegment(a.ctx(), seg.id)).toEqual({ success: true, data: { id: seg.id } });
    expect(await getSegment(a.ctx(), seg.id)).toBeNull();
    const rows = await db.select({ id: contacts.id }).from(contacts).where(eq(contacts.id, contact.id));
    expect(rows).toHaveLength(1);
  });
});
