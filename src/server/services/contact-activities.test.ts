// Fil d'activité (épic 1.5) : ordre, pagination par curseur, isolation entre workspaces, type inconnu, notes.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { addNoteSchema } from "@/server/schemas/contact-activities";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

import { addContactNote, listContactActivities } from "./contact-activities";
import { changeContactStage } from "./contacts";

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

let a: TestWorkspace;
let b: TestWorkspace;

beforeEach(async () => {
  a = await createTestWorkspace("act-a");
  b = await createTestWorkspace("act-b");
});
afterEach(cleanup);

async function insertActivities(ws: TestWorkspace, contactId: string, count: number, type = "note") {
  const base = Date.now() - count * 60_000;
  await db.insert(interactions).values(
    Array.from({ length: count }, (_, n) => ({
      workspaceId: ws.workspaceId,
      contactId,
      type,
      content: `Note ${n}`,
      createdAt: new Date(base + n * 60_000),
    })),
  );
}

async function mustList(ws: TestWorkspace, contactId: string, cursor?: string | null) {
  const result = await listContactActivities(ws.ctx(), contactId, { cursor });
  if (!result.success) throw new Error(`lecture refusée : ${result.code}`);
  return result.data;
}

describe("listContactActivities", () => {
  it("trie du plus récent au plus ancien", async () => {
    const contact = await insertTestContact(a);
    await insertActivities(a, contact.id, 3);
    const page = await mustList(a, contact.id);
    expect(page.items.map((item) => item.content)).toEqual(["Note 2", "Note 1", "Note 0"]);
    expect(page.nextCursor).toBeNull();
  });

  it("pagine par 30 sans doublon ni trou", async () => {
    const contact = await insertTestContact(a);
    await insertActivities(a, contact.id, 65);
    const first = await mustList(a, contact.id);
    expect(first.items).toHaveLength(30);
    expect(first.nextCursor).not.toBeNull();
    const second = await mustList(a, contact.id, first.nextCursor);
    expect(second.items).toHaveLength(30);
    const third = await mustList(a, contact.id, second.nextCursor);
    expect(third.items).toHaveLength(5);
    expect(third.nextCursor).toBeNull();
    const all = [...first.items, ...second.items, ...third.items];
    expect(new Set(all.map((item) => item.id)).size).toBe(65);
    expect(all[0]?.content).toBe("Note 64");
    expect(all[64]?.content).toBe("Note 0");
  });

  it("départage les Activités de même date par identifiant décroissant", async () => {
    const contact = await insertTestContact(a);
    const at = new Date(Date.now() - 10_000);
    await db.insert(interactions).values(
      Array.from({ length: 5 }, () => ({
        workspaceId: a.workspaceId,
        contactId: contact.id,
        type: "note",
        content: "même instant",
        createdAt: at,
      })),
    );
    const ids: string[] = [];
    let cursor: string | null = null;
    // Pages de 2 via la pagination interne : on vérifie l'ordre total sur l'ensemble
    for (let guard = 0; guard < 5; guard++) {
      const result = await listContactActivities(a.ctx(), contact.id, { limit: 2, cursor });
      if (!result.success) throw new Error("lecture refusée");
      ids.push(...result.data.items.map((item) => item.id));
      cursor = result.data.nextCursor;
      if (!cursor) break;
    }
    expect(ids).toHaveLength(5);
    expect(ids).toEqual([...ids].sort().reverse());
  });

  it("isolation : le contactId du workspace A utilisé depuis B donne NOT_FOUND, sans fuite", async () => {
    const contact = await insertTestContact(a);
    await insertActivities(a, contact.id, 2);
    const fromB = await listContactActivities(b.ctx(), contact.id);
    expect(fromB).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await listContactActivities(a.ctx("viewer"), UNKNOWN_ID)).toMatchObject({ code: "NOT_FOUND" });
  });

  it("isolation : l'ajout d'une note depuis B sur un contact de A est refusé et n'écrit rien", async () => {
    const contact = await insertTestContact(a);
    expect(await addContactNote(b.ctx(), contact.id, "intrusion")).toMatchObject({ code: "NOT_FOUND" });
    expect((await mustList(a, contact.id)).items).toHaveLength(0);
  });

  it("un curseur falsifié est rejeté (VALIDATION)", async () => {
    const contact = await insertTestContact(a);
    const forged = Buffer.from("1' OR 1=1 --|x", "utf8").toString("base64url");
    expect(await listContactActivities(a.ctx(), contact.id, { cursor: forged })).toMatchObject({ code: "VALIDATION" });
    expect(await listContactActivities(a.ctx(), contact.id, { cursor: "%%%" })).toMatchObject({ code: "VALIDATION" });
  });

  it("type inconnu en base : renvoyé tel quel, sans planter (metadata nulle ou inattendue)", async () => {
    const contact = await insertTestContact(a);
    // Le CHECK limite les types en base ; un type futur peut venir d'une version plus récente du code
    await insertActivities(a, contact.id, 1, "call");
    await db.insert(interactions).values({
      workspaceId: a.workspaceId,
      contactId: contact.id,
      type: "purchase",
      metadata: { montant: 49, imprevu: { a: 1 } },
    });
    const page = await mustList(a, contact.id);
    expect(page.items.map((item) => item.type).sort()).toEqual(["call", "purchase"]);
    expect(page.items.find((item) => item.type === "purchase")?.metadata).toMatchObject({ montant: 49 });
  });

  it("expose le nom de l'auteur, jamais son e-mail", async () => {
    const contact = await insertTestContact(a);
    const added = await addContactNote(a.ctx(), contact.id, "Appel de suivi");
    expect(added.success).toBe(true);
    const page = await mustList(a, contact.id);
    const [item] = page.items;
    expect(item?.authorName).toMatch(/^Test act-a/);
    expect(JSON.stringify(page)).not.toContain("@test.invalid");
  });

  it("reflète les actions du CRM : changement d'étape", async () => {
    const contact = await insertTestContact(a, { stageId: a.stageIds[0] });
    const target = a.stageIds[1];
    if (!target) throw new Error("étape absente");
    await changeContactStage(a.ctx(), contact.id, target);
    const page = await mustList(a, contact.id);
    expect(page.items[0]).toMatchObject({ type: "stage_changed", metadata: { toStageId: target } });
  });
});

describe("addContactNote", () => {
  it("écrit une note datée avec auteur, dans le workspace, distincte du mémo", async () => {
    const contact = await insertTestContact(a);
    const result = await addContactNote(a.ctx("editor"), contact.id, "Premier échange");
    expect(result).toMatchObject({ success: true, data: { type: "note", content: "Premier échange" } });
    const [row] = await db.select().from(interactions).where(eq(interactions.contactId, contact.id));
    expect(row).toMatchObject({ workspaceId: a.workspaceId, createdBy: a.userId, type: "note" });
    const [memo] = await db.select({ notes: contacts.notes }).from(contacts).where(eq(contacts.id, contact.id));
    expect(memo?.notes).toBeNull();
  });

  it("note de séance : marquée dans la metadata ; une note libre n'en a pas", async () => {
    const contact = await insertTestContact(a);
    const session = await addContactNote(a.ctx(), contact.id, "Objectif : tarifs", "session");
    expect(session).toMatchObject({ success: true, data: { type: "note", metadata: { kind: "session" } } });
    const free = await addContactNote(a.ctx(), contact.id, "Rappel");
    expect(free).toMatchObject({ success: true, data: { metadata: null } });
  });

  it("schéma : sorte de note « note » par défaut, sorte inconnue refusée", () => {
    const base = { contactId: UNKNOWN_ID, content: "x" };
    expect(addNoteSchema.parse(base).kind).toBe("note");
    expect(addNoteSchema.parse({ ...base, kind: "session" }).kind).toBe("session");
    expect(addNoteSchema.safeParse({ ...base, kind: "rdv" }).success).toBe(false);
  });

  it("schéma : texte rogné, vide refusé, 5000 caractères max", () => {
    const base = { contactId: UNKNOWN_ID };
    expect(addNoteSchema.parse({ ...base, content: "  salut  " }).content).toBe("salut");
    expect(addNoteSchema.safeParse({ ...base, content: "   " }).success).toBe(false);
    expect(addNoteSchema.safeParse({ ...base, content: "x".repeat(5001) }).success).toBe(false);
    expect(addNoteSchema.safeParse({ ...base, content: "x".repeat(5000) }).success).toBe(true);
  });
});
