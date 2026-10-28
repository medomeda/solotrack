// Cas limites ajoutés par la QA de l'épic 1.4 : saisies hostiles, contact sans étape, concurrence, étiquette supprimée.
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, contactTags, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { bulkScopeSchema } from "@/server/schemas/contact-bulk";
import { type ContactListQuery, DEFAULT_CONTACT_LIST_QUERY } from "@/server/schemas/contact-filters";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

import { bulkAddTag, bulkChangeStage } from "./contact-bulk";
import { exportContacts } from "./contact-export";
import { listContacts } from "./contacts";
import { deleteTag } from "./tags";

let ws: TestWorkspace;

beforeEach(async () => {
  ws = await createTestWorkspace("qa14");
});
afterEach(cleanup);

const query = (overrides: Partial<ContactListQuery>): ContactListQuery => ({
  ...DEFAULT_CONTACT_LIST_QUERY,
  ...overrides,
});

describe("recherche : saisies hostiles", () => {
  it("une tentative d'injection SQL est un texte littéral : aucun résultat, aucune erreur, table intacte", async () => {
    await insertTestContact(ws, { email: "inoffensif@test.invalid" });
    for (const q of ["'; drop table contacts; --", '" or 1=1 --', "a' or '1'='1", "%' or true or '%", "\\"]) {
      const result = await listContacts(ws.ctx(), query({ q }));
      expect(result.total, q).toBe(0);
    }
    expect((await listContacts(ws.ctx(), query({}))).total).toBe(1);
  });

  it("« % » et « _ » seuls ne correspondent pas à tout", async () => {
    await insertTestContact(ws, { email: "un@test.invalid" });
    await insertTestContact(ws, { email: "deux@test.invalid" });
    expect((await listContacts(ws.ctx(), query({ q: "%" }))).total).toBe(0);
    expect((await listContacts(ws.ctx(), query({ q: "_" }))).total).toBe(0);
  });

  it("recherche d'espaces uniquement : équivaut à aucune recherche", async () => {
    await insertTestContact(ws, { email: "un@test.invalid" });
    expect((await listContacts(ws.ctx(), query({ q: "   " }))).total).toBe(1);
  });
});

describe("export filtré : plafond de filtre, étiquettes et filtre vide", () => {
  it("un filtre sans résultat produit un CSV avec seulement l'en-tête", async () => {
    await insertTestContact(ws, { email: "un@test.invalid" });
    const result = await exportContacts(ws.ctx("viewer"), { filter: query({ q: "zzzz-introuvable" }) });
    expect(result.success && result.data.count).toBe(0);
    expect(result.success && result.data.csv.split("\r\n").filter(Boolean)).toHaveLength(1);
  });
});

describe("actions groupées : cas limites", () => {
  it("changement d'étape d'un contact sans étape : modifié, Activité avec fromStageId nul", async () => {
    const { id } = await insertTestContact(ws, { stageId: null });
    const target = ws.stageIds[1] ?? "";
    const result = await bulkChangeStage(ws.ctx(), { stageId: target, scope: { kind: "ids", ids: [id] } });
    expect(result).toEqual({ success: true, data: { affected: 1, skipped: 0 } });
    const [activity] = await db.select().from(interactions).where(eq(interactions.contactId, id));
    expect(activity?.type).toBe("stage_changed");
    expect(activity?.metadata).toMatchObject({ toStageId: target, fromStageId: null });
  });

  it("deux changements d'étape simultanés vers la même étape : une seule Activité par contact (pas de doublon)", async () => {
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push((await insertTestContact(ws, { stageId: ws.stageIds[0] })).id);
    const target = ws.stageIds[2] ?? "";
    const scope = { kind: "ids" as const, ids };
    const results = await Promise.all([
      bulkChangeStage(ws.ctx(), { stageId: target, scope }),
      bulkChangeStage(ws.ctx(), { stageId: target, scope }),
    ]);
    // Chaque appel réussit ou demande de recharger : jamais d'erreur interne
    for (const r of results) expect(r.success || r.code === "VALIDATION", JSON.stringify(r)).toBe(true);
    for (const id of ids) {
      const rows = await db
        .select()
        .from(interactions)
        .where(and(eq(interactions.contactId, id), eq(interactions.type, "stage_changed")));
      expect(rows.length, "Activités de changement d'étape").toBe(1);
    }
  });

  it("deux ajouts d'étiquette simultanés : une seule liaison par contact", async () => {
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push((await insertTestContact(ws)).id);
    const tagId = ws.tagIds[0] ?? "";
    const scope = { kind: "ids" as const, ids };
    const results = await Promise.all([bulkAddTag(ws.ctx(), { tagId, scope }), bulkAddTag(ws.ctx(), { tagId, scope })]);
    for (const r of results) expect(r.success || r.code === "VALIDATION", JSON.stringify(r)).toBe(true);
    const links = await db.select().from(contactTags).where(eq(contactTags.tagId, tagId));
    expect(links).toHaveLength(5);
  });

  it("portée filtre avec recherche littérale « % » : ne touche que les contacts qui contiennent « % »", async () => {
    const hit = (await insertTestContact(ws, { values: { firstName: "100%" } })).id;
    const miss = (await insertTestContact(ws, { values: { firstName: "Cent" } })).id;
    const scope = bulkScopeSchema.parse({ kind: "filter", query: { q: "100%" }, expectedCount: 1 });
    const result = await bulkAddTag(ws.ctx(), { tagId: ws.tagIds[0] ?? "", scope });
    expect(result).toEqual({ success: true, data: { affected: 1, skipped: 0 } });
    const rows = await db.select({ id: contactTags.contactId }).from(contactTags);
    expect(rows.map((r) => r.id)).toEqual([hit]);
    expect(rows.map((r) => r.id)).not.toContain(miss);
  });

  it("exactement 200 identifiants : accepté ; 201 : refusé par le schéma", () => {
    const make = (n: number) =>
      Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    expect(bulkScopeSchema.safeParse({ kind: "ids", ids: make(200) }).success).toBe(true);
    expect(bulkScopeSchema.safeParse({ kind: "ids", ids: make(201) }).success).toBe(false);
  });
});

describe("étiquette supprimée", () => {
  it("filtrer par l'identifiant d'une étiquette supprimée ne renvoie rien, les contacts restent listés", async () => {
    const { id } = await insertTestContact(ws);
    const tagId = ws.tagIds[0] ?? "";
    await db.insert(contactTags).values({ workspaceId: ws.workspaceId, contactId: id, tagId });
    expect((await listContacts(ws.ctx(), query({ tagIds: [tagId] }))).total).toBe(1);

    const deleted = await deleteTag(ws.ctx(), tagId);
    expect(deleted).toEqual({ success: true, data: { id: tagId, removedLinks: 1 } });

    expect((await listContacts(ws.ctx(), query({ tagIds: [tagId] }))).total).toBe(0);
    expect((await listContacts(ws.ctx(), query({ noTag: true }))).total).toBe(1);
    const [row] = await db.select({ id: contacts.id }).from(contacts).where(eq(contacts.id, id));
    expect(row?.id).toBe(id);
  });
});
