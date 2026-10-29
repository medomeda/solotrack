import { asc, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, contactTags, interactions, pipelineStages } from "@/db/schema";
import { db } from "@/lib/db";
import { DEFAULT_CONTACT_LIST_QUERY } from "@/server/schemas/contact-filters";
import {
  type ContactPatchInput,
  type CreateContactInput,
  contactPatchSchema,
  createContactSchema,
} from "@/server/schemas/contacts";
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
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

const pageQuery = (page: number) => ({ ...DEFAULT_CONTACT_LIST_QUERY, page });

let ws: TestWorkspace;

beforeEach(async () => {
  ws = await createTestWorkspace("a");
});
afterEach(cleanup);

/** Passe par le schéma Zod comme le fait la Server Action (normalisation de l'e-mail incluse). */
function parseCreate(input: Omit<CreateContactInput, "pipelineStageId"> & { pipelineStageId?: string }) {
  return createContactSchema.parse({ pipelineStageId: ws.stageIds[0], ...input });
}
const parsePatch = (patch: ContactPatchInput) => contactPatchSchema.parse(patch);
const newEmail = () => `n-${uniqueSuffix()}@test.invalid`;

async function create(input: Omit<CreateContactInput, "pipelineStageId"> & { pipelineStageId?: string }) {
  const result = await createContact(ws.ctx(), parseCreate(input));
  if (!result.success) throw new Error(`Création échouée : ${result.code}`);
  return result.data.id;
}

const activitiesOf = (contactId: string) =>
  db.select().from(interactions).where(eq(interactions.contactId, contactId)).orderBy(asc(interactions.createdAt));
const rowOf = async (id: string) => (await db.select().from(contacts).where(eq(contacts.id, id)))[0];

describe("createContact", () => {
  it("C-01 : création complète, type et étape donnés", async () => {
    const email = newEmail();
    const id = await create({
      email,
      firstName: "Awa",
      lastName: "Diallo",
      phone: "+33 6 12 34 56 78",
      type: "client",
      pipelineStageId: ws.stageIds[2],
    });
    const row = await rowOf(id);
    expect(row).toMatchObject({
      workspaceId: ws.workspaceId,
      email,
      firstName: "Awa",
      lastName: "Diallo",
      phone: "+33 6 12 34 56 78",
      type: "client",
      pipelineStageId: ws.stageIds[2],
    });
  });

  it("C-02 : e-mail seul, type « prospect » par défaut, champs facultatifs à null", async () => {
    const id = await create({ email: newEmail() });
    const row = await rowOf(id);
    expect(row).toMatchObject({ type: "prospect", firstName: null, lastName: null, phone: null, leadScore: 0 });
  });

  it("C-05 : doublon exact -> DUPLICATE avec le contact existant du même workspace", async () => {
    const email = newEmail();
    const existing = await create({ email });
    const result = await createContact(ws.ctx(), parseCreate({ email }));
    expect(result).toEqual({
      success: false,
      error: "Ce contact existe déjà",
      code: "DUPLICATE",
      details: { existingContactId: existing },
    });
  });

  it("C-06 : doublon avec une autre casse et des espaces (normalisés par le schéma)", async () => {
    const email = newEmail();
    const existing = await create({ email });
    const result = await createContact(ws.ctx(), parseCreate({ email: `  ${email.toUpperCase()} ` }));
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.code).toBe("DUPLICATE");
      expect(result.details?.existingContactId).toBe(existing);
    }
    expect(await db.select().from(contacts).where(eq(contacts.workspaceId, ws.workspaceId))).toHaveLength(1);
  });

  it("C-07 : deux créations simultanées du même e-mail -> un seul contact, l'autre DUPLICATE", async () => {
    const email = newEmail();
    const results = await Promise.all([
      createContact(ws.ctx(), parseCreate({ email })),
      createContact(ws.ctx(), parseCreate({ email })),
    ]);
    const successes = results.filter((r) => r.success);
    const failures = results.filter((r) => !r.success);
    expect(successes).toHaveLength(1);
    expect(failures).toHaveLength(1);

    const rows = await db.select().from(contacts).where(eq(contacts.workspaceId, ws.workspaceId));
    expect(rows).toHaveLength(1);
    const failure = failures[0];
    expect(failure?.success === false && failure.code).toBe("DUPLICATE");
    expect(failure?.success === false && failure.details?.existingContactId).toBe(rows[0]?.id);
    // Une seule Activité de création : la transaction perdante est annulée
    expect(await db.select().from(interactions).where(eq(interactions.workspaceId, ws.workspaceId))).toHaveLength(1);
  });

  it("C-08 : une Activité contact_created est tracée, origine « manual », auteur = utilisateur", async () => {
    const id = await create({ email: newEmail() });
    const acts = await activitiesOf(id);
    expect(acts).toHaveLength(1);
    expect(acts[0]).toMatchObject({
      type: "contact_created",
      workspaceId: ws.workspaceId,
      createdBy: ws.userId,
      metadata: { origin: "manual" },
    });
  });

  it("C-09 : l'origine est la source manual_entry du workspace", async () => {
    const id = await create({ email: newEmail() });
    expect((await rowOf(id))?.sourceId).toBe(ws.sourceId);
    expect((await getContact(ws.ctx(), id))?.sourceName).toBe("Saisie manuelle");
  });

  it("NO_STAGE : workspace sans aucune étape", async () => {
    await db.delete(pipelineStages).where(eq(pipelineStages.workspaceId, ws.workspaceId));
    const result = await createContact(ws.ctx(), parseCreate({ email: newEmail(), pipelineStageId: UNKNOWN_ID }));
    expect(result).toMatchObject({ success: false, code: "NO_STAGE" });
    expect(await db.select().from(contacts).where(eq(contacts.workspaceId, ws.workspaceId))).toHaveLength(0);
  });

  it("étape inexistante -> NOT_FOUND, rien créé", async () => {
    const result = await createContact(ws.ctx(), parseCreate({ email: newEmail(), pipelineStageId: UNKNOWN_ID }));
    expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await db.select().from(contacts).where(eq(contacts.workspaceId, ws.workspaceId))).toHaveLength(0);
    expect(await db.select().from(interactions).where(eq(interactions.workspaceId, ws.workspaceId))).toHaveLength(0);
  });

  it("C-25 : accents et caractères non latins conservés", async () => {
    const id = await create({ email: newEmail(), firstName: "Élodie-Zoë", lastName: "Ñandú 山田 مريم" });
    const row = await rowOf(id);
    expect(row?.firstName).toBe("Élodie-Zoë");
    expect(row?.lastName).toBe("Ñandú 山田 مريم");
  });

  it("C-24 : les balises HTML sont stockées telles quelles (échappement à l'affichage)", async () => {
    const payload = '<script>alert("x")</script><b>Bob</b>';
    const id = await create({ email: newEmail(), firstName: payload });
    expect((await rowOf(id))?.firstName).toBe(payload);
  });
});

describe("updateContact", () => {
  it("C-13 : change le type", async () => {
    const id = await create({ email: newEmail() });
    const result = await updateContact(ws.ctx(), id, parsePatch({ type: "student" }));
    expect(result.success && result.data.type).toBe("student");
    expect((await rowOf(id))?.type).toBe("student");
  });

  it("modifie les champs présents et laisse les autres inchangés", async () => {
    const id = await create({ email: newEmail(), firstName: "Awa", lastName: "Diallo" });
    const result = await updateContact(ws.ctx(), id, parsePatch({ firstName: "Aïssatou", leadScore: 42 }));
    expect(result.success && result.data).toMatchObject({ firstName: "Aïssatou", lastName: "Diallo", leadScore: 42 });
  });

  it("effacement : une chaîne vide devient null", async () => {
    const id = await create({ email: newEmail(), firstName: "Awa", phone: "0102030405" });
    const result = await updateContact(ws.ctx(), id, parsePatch({ firstName: "   ", phone: "" }));
    expect(result.success && result.data).toMatchObject({ firstName: null, phone: null });
    expect(await rowOf(id)).toMatchObject({ firstName: null, phone: null });
  });

  it("e-mail déjà pris -> DUPLICATE (lien vers l'autre contact), contact inchangé", async () => {
    const taken = newEmail();
    const other = await create({ email: taken });
    const id = await create({ email: newEmail() });
    const before = await rowOf(id);
    const result = await updateContact(ws.ctx(), id, parsePatch({ email: taken.toUpperCase() }));
    expect(result).toMatchObject({ success: false, code: "DUPLICATE", details: { existingContactId: other } });
    expect((await rowOf(id))?.email).toBe(before?.email);
  });

  it("e-mail vers sa propre adresse -> succès", async () => {
    const email = newEmail();
    const id = await create({ email });
    const result = await updateContact(ws.ctx(), id, parsePatch({ email: ` ${email.toUpperCase()}` }));
    expect(result.success).toBe(true);
    expect((await rowOf(id))?.email).toBe(email);
  });

  it("C-15 : sourceId est refusé par le schéma et l'origine ne change jamais", async () => {
    const id = await create({ email: newEmail() });
    expect(contactPatchSchema.safeParse({ sourceId: UNKNOWN_ID }).success).toBe(false);
    await updateContact(ws.ctx(), id, parsePatch({ firstName: "X", type: "client" }));
    expect((await rowOf(id))?.sourceId).toBe(ws.sourceId);
  });

  it("contact inconnu -> NOT_FOUND", async () => {
    expect(await updateContact(ws.ctx(), UNKNOWN_ID, parsePatch({ firstName: "X" }))).toMatchObject({
      success: false,
      code: "NOT_FOUND",
    });
  });
});

describe("updateContactNotes", () => {
  it("persiste les notes et renvoie la date d'enregistrement", async () => {
    const id = await create({ email: newEmail() });
    const result = await updateContactNotes(ws.ctx(), id, "Rappeler jeudi\nTrès motivée");
    expect(result.success && Number.isNaN(Date.parse(result.data.savedAt))).toBe(false);
    expect((await rowOf(id))?.notes).toBe("Rappeler jeudi\nTrès motivée");
    expect((await getContact(ws.ctx(), id))?.notes).toBe("Rappeler jeudi\nTrès motivée");
  });

  it("null efface les notes", async () => {
    const id = await create({ email: newEmail() });
    await updateContactNotes(ws.ctx(), id, "à effacer");
    const result = await updateContactNotes(ws.ctx(), id, null);
    expect(result.success).toBe(true);
    expect((await rowOf(id))?.notes).toBeNull();
  });

  it("contact inconnu -> NOT_FOUND", async () => {
    expect(await updateContactNotes(ws.ctx(), UNKNOWN_ID, "x")).toMatchObject({ success: false, code: "NOT_FOUND" });
  });
});

describe("changeContactStage", () => {
  it("C-14 : met à jour l'étape ET trace stage_changed avec les noms", async () => {
    const id = await create({ email: newEmail(), pipelineStageId: ws.stageIds[0] });
    const result = await changeContactStage(ws.ctx(), id, ws.stageIds[2] ?? "");
    expect(result).toEqual({ success: true, data: { pipelineStageId: ws.stageIds[2], stageName: "Qualifié" } });
    expect((await rowOf(id))?.pipelineStageId).toBe(ws.stageIds[2]);

    const stageChanged = (await activitiesOf(id)).filter((a) => a.type === "stage_changed");
    expect(stageChanged).toHaveLength(1);
    expect(stageChanged[0]).toMatchObject({
      createdBy: ws.userId,
      metadata: {
        fromStageId: ws.stageIds[0],
        toStageId: ws.stageIds[2],
        fromStageName: "Nouveau",
        toStageName: "Qualifié",
      },
    });
  });

  it("même étape : succès sans Activité supplémentaire", async () => {
    const id = await create({ email: newEmail(), pipelineStageId: ws.stageIds[1] });
    const result = await changeContactStage(ws.ctx(), id, ws.stageIds[1] ?? "");
    expect(result.success).toBe(true);
    expect((await activitiesOf(id)).filter((a) => a.type === "stage_changed")).toHaveLength(0);
  });

  it("étape inexistante ou contact inconnu -> NOT_FOUND", async () => {
    const id = await create({ email: newEmail() });
    expect(await changeContactStage(ws.ctx(), id, UNKNOWN_ID)).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await changeContactStage(ws.ctx(), UNKNOWN_ID, ws.stageIds[1] ?? "")).toMatchObject({
      success: false,
      code: "NOT_FOUND",
    });
    expect((await activitiesOf(id)).filter((a) => a.type === "stage_changed")).toHaveLength(0);
  });
});

describe("étiquettes", () => {
  it("lie, lie deux fois (idempotent), délie, et renvoie la liste à jour", async () => {
    const id = await create({ email: newEmail() });
    const [chaud, froid] = [ws.tagIds[0] ?? "", ws.tagIds[1] ?? ""];

    const first = await addTagToContact(ws.ctx(), id, chaud);
    expect(first.success && first.data.tags.map((t) => t.name)).toEqual(["Chaud"]);
    const again = await addTagToContact(ws.ctx(), id, chaud);
    expect(again.success && again.data.tags).toHaveLength(1);
    const both = await addTagToContact(ws.ctx(), id, froid);
    expect(both.success && both.data.tags.map((t) => t.name)).toEqual(["Chaud", "Froid"]);
    expect(await db.select().from(contactTags).where(eq(contactTags.contactId, id))).toHaveLength(2);

    const removed = await removeTagFromContact(ws.ctx(), id, chaud);
    expect(removed.success && removed.data.tags.map((t) => t.name)).toEqual(["Froid"]);
    // Délier une étiquette non liée : sans effet, sans erreur
    const removedAgain = await removeTagFromContact(ws.ctx(), id, chaud);
    expect(removedAgain.success && removedAgain.data.tags).toHaveLength(1);
  });

  it("trace tag_added / tag_removed (une seule fois, nom au moment de l'action), jamais pour un no-op", async () => {
    const id = await create({ email: newEmail() });
    const chaud = ws.tagIds[0] ?? "";
    const tagActs = async () =>
      (await activitiesOf(id)).filter((a) => a.type === "tag_added" || a.type === "tag_removed");

    await addTagToContact(ws.ctx(), id, chaud);
    await addTagToContact(ws.ctx(), id, chaud); // déjà lié : aucune Activité
    expect(await tagActs()).toHaveLength(1);
    expect((await tagActs())[0]).toMatchObject({
      type: "tag_added",
      metadata: { tagId: chaud, tagName: "Chaud" },
      createdBy: ws.userId,
    });

    await removeTagFromContact(ws.ctx(), id, chaud);
    await removeTagFromContact(ws.ctx(), id, chaud); // plus lié : aucune Activité
    const acts = await tagActs();
    expect(acts.map((a) => a.type).sort()).toEqual(["tag_added", "tag_removed"]);
    expect(acts.find((a) => a.type === "tag_removed")?.metadata).toEqual({ tagId: chaud, tagName: "Chaud" });
  });

  it("étiquette ou contact inexistant -> NOT_FOUND", async () => {
    const id = await create({ email: newEmail() });
    expect(await addTagToContact(ws.ctx(), id, UNKNOWN_ID)).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await removeTagFromContact(ws.ctx(), id, UNKNOWN_ID)).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await addTagToContact(ws.ctx(), UNKNOWN_ID, ws.tagIds[0] ?? "")).toMatchObject({
      success: false,
      code: "NOT_FOUND",
    });
    expect(await db.select().from(contactTags).where(eq(contactTags.contactId, id))).toHaveLength(0);
  });
});

describe("deleteContact", () => {
  it("C-19 : supprime le contact, ses Activités et ses liaisons d'étiquettes, sans orphelin", async () => {
    const id = await create({ email: newEmail() });
    const keeper = await create({ email: newEmail() });
    await addTagToContact(ws.ctx(), id, ws.tagIds[0] ?? "");
    await addTagToContact(ws.ctx(), keeper, ws.tagIds[0] ?? "");
    await changeContactStage(ws.ctx(), id, ws.stageIds[1] ?? "");
    expect((await activitiesOf(id)).length).toBeGreaterThanOrEqual(2);

    expect(await deleteContact(ws.ctx(), id)).toEqual({ success: true, data: { id } });

    expect(await getContact(ws.ctx(), id)).toBeNull();
    expect(await rowOf(id)).toBeUndefined();
    expect(await activitiesOf(id)).toHaveLength(0);
    expect(await db.select().from(contactTags).where(eq(contactTags.contactId, id))).toHaveLength(0);
    // Le contact voisin est intact
    // création + tag_added
    expect(await activitiesOf(keeper)).toHaveLength(2);
    expect(await db.select().from(contactTags).where(eq(contactTags.contactId, keeper))).toHaveLength(1);
    // Aucune Activité ni liaison orpheline dans le workspace
    const remainingIds = (await db.select({ id: contacts.id }).from(contacts)).map((c) => c.id);
    const workspaceActs = await db.select().from(interactions).where(eq(interactions.workspaceId, ws.workspaceId));
    expect(workspaceActs.every((a) => remainingIds.includes(a.contactId))).toBe(true);
    const workspaceLinks = await db.select().from(contactTags).where(eq(contactTags.workspaceId, ws.workspaceId));
    expect(workspaceLinks.every((l) => remainingIds.includes(l.contactId))).toBe(true);
  });

  it("C-22 : l'e-mail redevient disponible après suppression", async () => {
    const email = newEmail();
    const id = await create({ email });
    await deleteContact(ws.ctx(), id);
    const recreated = await createContact(ws.ctx(), parseCreate({ email }));
    expect(recreated.success).toBe(true);
  });

  it("contact inconnu -> NOT_FOUND", async () => {
    expect(await deleteContact(ws.ctx(), UNKNOWN_ID)).toMatchObject({ success: false, code: "NOT_FOUND" });
  });
});

describe("listContacts", () => {
  it("51 contacts -> 2 pages (50 + 1), tri par date décroissante, total exact", async () => {
    const base = Date.now() - 3_600_000;
    const ids: string[] = [];
    for (let i = 0; i < 51; i++) {
      const { id } = await insertTestContact(ws, { stageId: ws.stageIds[0], createdAt: new Date(base + i * 1000) });
      ids.push(id);
    }
    const page1 = await listContacts(ws.ctx(), pageQuery(1));
    expect(page1).toMatchObject({ page: 1, pageSize: 50, total: 51, totalPages: 2 });
    expect(page1.items).toHaveLength(50);
    expect(page1.items.map((i) => i.id)).toEqual([...ids].reverse().slice(0, 50));

    const page2 = await listContacts(ws.ctx(), pageQuery(2));
    expect(page2.page).toBe(2);
    expect(page2.items.map((i) => i.id)).toEqual([ids[0]]);
  }, 30_000);

  it("page hors limites ou invalide : bornée", async () => {
    await insertTestContact(ws);
    expect((await listContacts(ws.ctx(), pageQuery(99))).page).toBe(1);
    expect((await listContacts(ws.ctx(), pageQuery(0))).page).toBe(1);
    expect((await listContacts(ws.ctx(), pageQuery(-3))).page).toBe(1);
    expect((await listContacts(ws.ctx(), pageQuery(1.5))).page).toBe(1);
  });

  it("workspace vide : page 1 sur 1, aucun élément", async () => {
    expect(await listContacts(ws.ctx(), pageQuery(1))).toMatchObject({ items: [], total: 0, totalPages: 1, page: 1 });
  });

  it("les lignes portent étiquettes, étape, origine et type", async () => {
    const id = await create({ email: newEmail(), pipelineStageId: ws.stageIds[3], type: "client" });
    await addTagToContact(ws.ctx(), id, ws.tagIds[2] ?? "");
    await addTagToContact(ws.ctx(), id, ws.tagIds[0] ?? "");
    const bare = await create({ email: newEmail() });

    const { items } = await listContacts(ws.ctx(), pageQuery(1));
    const row = items.find((i) => i.id === id);
    expect(row).toMatchObject({ type: "client", stageName: "Client", sourceName: "Saisie manuelle" });
    expect(row?.stageColor).toMatch(/^#[0-9a-fA-F]{6}$/);
    expect(row?.tags.map((t) => t.name)).toEqual(["Chaud", "Tiède"]);
    expect(items.find((i) => i.id === bare)?.tags).toEqual([]);
  });
});

describe("getContact", () => {
  it("renvoie les champs, étiquettes, étape et origine", async () => {
    const id = await create({
      email: newEmail(),
      firstName: "Awa",
      phone: "0102030405",
      type: "student",
      pipelineStageId: ws.stageIds[4],
    });
    await updateContactNotes(ws.ctx(), id, "note");
    await addTagToContact(ws.ctx(), id, ws.tagIds[1] ?? "");
    const detail = await getContact(ws.ctx(), id);
    expect(detail).toMatchObject({
      id,
      firstName: "Awa",
      lastName: null,
      phone: "0102030405",
      type: "student",
      leadScore: 0,
      notes: "note",
      sourceName: "Saisie manuelle",
      pipelineStageId: ws.stageIds[4],
      stageName: "Élève actif",
    });
    expect(detail?.tags.map((t) => t.name)).toEqual(["Froid"]);
    expect(detail?.createdAt).toBeInstanceOf(Date);
  });

  it("null pour un identifiant inconnu", async () => {
    expect(await getContact(ws.ctx(), UNKNOWN_ID)).toBeNull();
  });
});
