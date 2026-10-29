// Isolation inter-workspace des services « contacts » : un workspace ne lit, ne modifie et ne supprime jamais
// une donnée d'un autre, et la réponse est indiscernable de « n'existe pas » (security.md §1-2).
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, contactTags, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { DEFAULT_CONTACT_LIST_QUERY } from "@/server/schemas/contact-filters";
import { contactPatchSchema, createContactSchema } from "@/server/schemas/contacts";
import {
  addTagToContact,
  changeContactStage,
  createContact,
  deleteContact,
  getContact,
  listContacts,
  removeTagFromContact,
  updateContact,
  updateContactNotes,
} from "@/server/services/contacts";
import { listStageOptions, listTagOptions } from "@/server/services/workspace-catalog";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

const pageQuery = (page: number) => ({ ...DEFAULT_CONTACT_LIST_QUERY, page });

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

let a: TestWorkspace;
let b: TestWorkspace;
let contactA: string;
let contactB: string;
let emailB: string;

async function seed(ws: TestWorkspace, email: string): Promise<string> {
  const result = await createContact(
    ws.ctx(),
    createContactSchema.parse({ email, firstName: "Initial", pipelineStageId: ws.stageIds[0] }),
  );
  if (!result.success) throw new Error("Création de test échouée");
  return result.data.id;
}

beforeEach(async () => {
  a = await createTestWorkspace("a");
  b = await createTestWorkspace("b");
  emailB = `b-${uniqueSuffix()}@test.invalid`;
  contactA = await seed(a, `a-${uniqueSuffix()}@test.invalid`);
  contactB = await seed(b, emailB);
});
afterEach(cleanup);

/** Photographie complète du contact de B (ligne, Activités, liaisons) pour prouver qu'il n'a pas bougé. */
async function snapshotOfB() {
  return {
    row: (await db.select().from(contacts).where(eq(contacts.id, contactB)))[0],
    activities: await db.select().from(interactions).where(eq(interactions.contactId, contactB)),
    links: await db.select().from(contactTags).where(eq(contactTags.contactId, contactB)),
  };
}

describe("isolation des lectures", () => {
  it("ISO-01 : lire un contact de B depuis A -> null, identique à un identifiant inexistant", async () => {
    const foreign = await getContact(a.ctx(), contactB);
    const missing = await getContact(a.ctx(), UNKNOWN_ID);
    expect(foreign).toBeNull();
    expect(foreign).toStrictEqual(missing);
    // B lit bien le sien
    expect((await getContact(b.ctx(), contactB))?.id).toBe(contactB);
  });

  it("ISO-02 : liste et total limités au workspace", async () => {
    const pageA = await listContacts(a.ctx(), pageQuery(1));
    expect(pageA.total).toBe(1);
    expect(pageA.items.map((i) => i.id)).toEqual([contactA]);
    const pageB = await listContacts(b.ctx(), pageQuery(1));
    expect(pageB.total).toBe(1);
    expect(pageB.items.map((i) => i.id)).toEqual([contactB]);
  });

  it("listStageOptions et listTagOptions limités au workspace", async () => {
    const stagesA = await listStageOptions(a.ctx());
    expect(stagesA.map((s) => s.id)).toEqual(a.stageIds);
    expect(stagesA.some((s) => b.stageIds.includes(s.id))).toBe(false);
    const tagsA = await listTagOptions(a.ctx());
    expect(tagsA.map((t) => t.id).sort()).toEqual([...a.tagIds].sort());
    expect(tagsA.some((t) => b.tagIds.includes(t.id))).toBe(false);
  });
});

describe("isolation des écritures", () => {
  it("ISO-05 : modifier / noter un contact de B -> NOT_FOUND identique à « inconnu », B inchangé", async () => {
    const before = await snapshotOfB();
    const patch = contactPatchSchema.parse({
      firstName: "Piraté",
      type: "client",
      email: `x-${uniqueSuffix()}@t.invalid`,
    });

    const foreignUpdate = await updateContact(a.ctx(), contactB, patch);
    expect(foreignUpdate).toStrictEqual(await updateContact(a.ctx(), UNKNOWN_ID, patch));
    expect(foreignUpdate).toMatchObject({ success: false, code: "NOT_FOUND" });

    const foreignNotes = await updateContactNotes(a.ctx(), contactB, "piraté");
    expect(foreignNotes).toStrictEqual(await updateContactNotes(a.ctx(), UNKNOWN_ID, "piraté"));
    expect(foreignNotes).toMatchObject({ success: false, code: "NOT_FOUND" });

    expect(await snapshotOfB()).toEqual(before);
  });

  it("ISO-05 bis : reprendre l'e-mail d'un contact de B est autorisé et ne touche pas B", async () => {
    // Le contact A prend l'e-mail de B : autorisé (unicité par workspace), sans lien vers B
    const result = await updateContact(a.ctx(), contactA, contactPatchSchema.parse({ email: emailB }));
    expect(result.success).toBe(true);
    expect((await getContact(b.ctx(), contactB))?.email).toBe(emailB);
  });

  it("ISO-06 : supprimer un contact de B -> NOT_FOUND identique à « inconnu », toujours présent", async () => {
    const before = await snapshotOfB();
    const foreign = await deleteContact(a.ctx(), contactB);
    expect(foreign).toStrictEqual(await deleteContact(a.ctx(), UNKNOWN_ID));
    expect(foreign).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await snapshotOfB()).toEqual(before);
    expect(before.row).toBeDefined();
  });

  it("ISO-07 : déplacer vers une étape d'un autre workspace -> NOT_FOUND des deux côtés, aucune Activité", async () => {
    const beforeA = await db.select().from(interactions).where(eq(interactions.contactId, contactA));
    const beforeB = await snapshotOfB();

    const aToB = await changeContactStage(a.ctx(), contactA, b.stageIds[3] ?? "");
    const bToA = await changeContactStage(b.ctx(), contactB, a.stageIds[3] ?? "");
    const foreignContact = await changeContactStage(a.ctx(), contactB, a.stageIds[3] ?? "");
    const unknown = await changeContactStage(a.ctx(), UNKNOWN_ID, a.stageIds[3] ?? "");

    for (const r of [aToB, bToA, foreignContact]) expect(r).toStrictEqual(unknown);
    expect(unknown).toMatchObject({ success: false, code: "NOT_FOUND" });

    expect((await db.select().from(contacts).where(eq(contacts.id, contactA)))[0]?.pipelineStageId).toBe(a.stageIds[0]);
    expect(await db.select().from(interactions).where(eq(interactions.contactId, contactA))).toEqual(beforeA);
    expect(await snapshotOfB()).toEqual(beforeB);
  });

  it("création avec une étape d'un autre workspace -> NOT_FOUND, rien créé", async () => {
    const result = await createContact(
      a.ctx(),
      createContactSchema.parse({ email: `n-${uniqueSuffix()}@t.invalid`, pipelineStageId: b.stageIds[0] }),
    );
    expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await db.select().from(contacts).where(eq(contacts.workspaceId, a.workspaceId))).toHaveLength(1);
  });

  it("ISO-08 : lier une étiquette d'un autre workspace (et inversement) -> NOT_FOUND, aucune liaison", async () => {
    const beforeB = await snapshotOfB();
    const results = [
      await addTagToContact(a.ctx(), contactA, b.tagIds[0] ?? ""),
      await addTagToContact(b.ctx(), contactB, a.tagIds[0] ?? ""),
      await addTagToContact(a.ctx(), contactB, a.tagIds[0] ?? ""),
      await removeTagFromContact(a.ctx(), contactA, b.tagIds[0] ?? ""),
      await removeTagFromContact(a.ctx(), contactB, a.tagIds[0] ?? ""),
    ];
    const unknown = await addTagToContact(a.ctx(), UNKNOWN_ID, a.tagIds[0] ?? "");
    for (const r of results) expect(r).toStrictEqual(unknown);
    expect(unknown).toMatchObject({ success: false, code: "NOT_FOUND" });

    expect(await db.select().from(contactTags).where(eq(contactTags.contactId, contactA))).toHaveLength(0);
    expect(await db.select().from(contactTags).where(eq(contactTags.contactId, contactB))).toHaveLength(0);
    // Aucune Activité d'étiquette n'a été écrite, ni dans A ni dans B
    const tagActs = (await db.select().from(interactions)).filter(
      (i) => (i.type === "tag_added" || i.type === "tag_removed") && [contactA, contactB].includes(i.contactId),
    );
    expect(tagActs).toHaveLength(0);
    expect(await snapshotOfB()).toEqual(beforeB);
  });

  it("retirer une étiquette liée sur un contact de B depuis A ne casse pas la liaison de B", async () => {
    await addTagToContact(b.ctx(), contactB, b.tagIds[0] ?? "");
    const result = await removeTagFromContact(a.ctx(), contactB, b.tagIds[0] ?? "");
    expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await db.select().from(contactTags).where(eq(contactTags.contactId, contactB))).toHaveLength(1);
  });
});

describe("unicité par workspace", () => {
  it("ISO-19 : le même e-mail dans A et B est autorisé", async () => {
    const result = await createContact(
      a.ctx(),
      createContactSchema.parse({ email: emailB.toUpperCase(), pipelineStageId: a.stageIds[0] }),
    );
    expect(result.success).toBe(true);
    expect(await db.select().from(contacts).where(eq(contacts.email, emailB))).toHaveLength(2);
  });

  it("ISO-20 : le doublon détecté dans A pointe vers un contact de A, jamais de B", async () => {
    const created = await createContact(
      a.ctx(),
      createContactSchema.parse({ email: emailB, pipelineStageId: a.stageIds[0] }),
    );
    expect(created.success).toBe(true);
    const duplicate = await createContact(
      a.ctx(),
      createContactSchema.parse({ email: emailB, pipelineStageId: a.stageIds[0] }),
    );
    expect(duplicate.success).toBe(false);
    if (duplicate.success) return;
    expect(duplicate.code).toBe("DUPLICATE");
    const linked = duplicate.details?.existingContactId;
    expect(linked).toBeDefined();
    expect(linked).not.toBe(contactB);
    const [row] = await db
      .select()
      .from(contacts)
      .where(eq(contacts.id, linked ?? ""));
    expect(row?.workspaceId).toBe(a.workspaceId);
    expect(created.success && created.data.id).toBe(linked);
  });

  it("DUPLICATE en modification : le lien ne pointe que vers un contact du même workspace", async () => {
    const second = await seed(a, `a2-${uniqueSuffix()}@test.invalid`);
    const taken = (await getContact(a.ctx(), contactA))?.email ?? "";
    const result = await updateContact(a.ctx(), second, contactPatchSchema.parse({ email: taken }));
    expect(result).toMatchObject({ success: false, code: "DUPLICATE", details: { existingContactId: contactA } });
  });
});
