import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import { contacts, contactTags, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { RESULT_MESSAGES, type Result } from "@/lib/result";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

const { getWorkspaceContext, revalidatePath } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  addTagToContactAction,
  changeContactStageAction,
  createContactAction,
  deleteContactAction,
  removeTagFromContactAction,
  updateContactAction,
  updateContactNotesAction,
} from "./contacts";

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

let a: TestWorkspace;
let b: TestWorkspace;
let contactA: string;
let contactB: string;

function actAs(role: WorkspaceRole | null, ws: TestWorkspace = a) {
  getWorkspaceContext.mockResolvedValue(role ? ws.ctx(role) : null);
}
const newEmail = () => `n-${uniqueSuffix()}@test.invalid`;

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  revalidatePath.mockReset();
  a = await createTestWorkspace("a");
  b = await createTestWorkspace("b");
  contactA = (await insertTestContact(a, { stageId: a.stageIds[0] })).id;
  contactB = (await insertTestContact(b, { stageId: b.stageIds[0] })).id;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup();
});

/** Actions d'écriture ouvertes à `editor` ; chacune cible un contact donné du workspace A. */
const writeActions: Array<{ name: string; run: (target: string) => Promise<Result<unknown>> }> = [
  {
    name: "createContactAction",
    run: () => createContactAction({ email: newEmail(), pipelineStageId: a.stageIds[0] }),
  },
  { name: "updateContactAction", run: (id) => updateContactAction({ id, patch: { firstName: "Nouveau" } }) },
  { name: "updateContactNotesAction", run: (id) => updateContactNotesAction({ id, notes: "note" }) },
  {
    name: "changeContactStageAction",
    run: (id) => changeContactStageAction({ id, pipelineStageId: a.stageIds[1] }),
  },
  { name: "addTagToContactAction", run: (id) => addTagToContactAction({ contactId: id, tagId: a.tagIds[0] }) },
  {
    name: "removeTagFromContactAction",
    run: (id) => removeTagFromContactAction({ contactId: id, tagId: a.tagIds[0] }),
  },
];

async function countOf(workspaceId: string) {
  return (await db.select().from(contacts).where(eq(contacts.workspaceId, workspaceId))).length;
}

describe("ISO-23 : sans contexte", () => {
  it.each([
    ...writeActions.map((w) => [w.name, w.run] as const),
    ["deleteContactAction", (id: string) => deleteContactAction({ id })] as const,
  ])("%s -> UNAUTHORIZED, aucun effet, aucune revalidation", async (_name, run) => {
    actAs(null);
    const result = await run(contactA);
    expect(result).toEqual({ success: false, error: "Non authentifié", code: "UNAUTHORIZED" });
    expect(await countOf(a.workspaceId)).toBe(1);
    expect(await db.select().from(interactions).where(eq(interactions.workspaceId, a.workspaceId))).toHaveLength(0);
    expect(await db.select().from(contactTags).where(eq(contactTags.workspaceId, a.workspaceId))).toHaveLength(0);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("l'UNAUTHORIZED est prioritaire sur une entrée invalide", async () => {
    actAs(null);
    expect(await createContactAction(null)).toMatchObject({ success: false, code: "UNAUTHORIZED" });
  });
});

describe("validation des entrées", () => {
  const invalidInputs: Array<[string, unknown]> = [
    ["null", null],
    ["undefined", undefined],
    ["chaîne", "contact"],
    ["objet vide", {}],
  ];

  it.each(invalidInputs)("chaque action rejette %s -> VALIDATION", async (_label, input) => {
    actAs("admin");
    const actions = [
      createContactAction,
      updateContactAction,
      updateContactNotesAction,
      changeContactStageAction,
      addTagToContactAction,
      removeTagFromContactAction,
      deleteContactAction,
    ];
    for (const action of actions) {
      expect(await action(input)).toEqual({ success: false, error: "Données invalides", code: "VALIDATION" });
    }
    expect(await countOf(a.workspaceId)).toBe(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("mauvais UUID -> VALIDATION", async () => {
    actAs("admin");
    expect(await deleteContactAction({ id: "pas-un-uuid" })).toMatchObject({ code: "VALIDATION" });
    expect(await updateContactAction({ id: "123", patch: { firstName: "X" } })).toMatchObject({ code: "VALIDATION" });
    expect(await changeContactStageAction({ id: contactA, pipelineStageId: "x" })).toMatchObject({
      code: "VALIDATION",
    });
    expect(await createContactAction({ email: newEmail(), pipelineStageId: "x" })).toMatchObject({
      code: "VALIDATION",
    });
  });

  it("e-mail vide ou invalide -> VALIDATION, rien créé", async () => {
    actAs("admin");
    for (const email of ["", "   ", "pas-un-email", "a@", 42]) {
      expect(await createContactAction({ email, pipelineStageId: a.stageIds[0] })).toMatchObject({
        code: "VALIDATION",
      });
    }
    expect(await countOf(a.workspaceId)).toBe(1);
  });

  it("clé inconnue (sourceId, workspaceId) dans le patch -> VALIDATION, contact inchangé", async () => {
    actAs("admin");
    const before = (await db.select().from(contacts).where(eq(contacts.id, contactA)))[0];
    for (const extra of [{ sourceId: UNKNOWN_ID }, { workspaceId: b.workspaceId }, { id: contactB }]) {
      expect(await updateContactAction({ id: contactA, patch: { firstName: "X", ...extra } })).toMatchObject({
        success: false,
        code: "VALIDATION",
      });
    }
    expect(await updateContactAction({ id: contactA, patch: {} })).toMatchObject({ code: "VALIDATION" });
    expect((await db.select().from(contacts).where(eq(contacts.id, contactA)))[0]).toEqual(before);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("un workspaceId de B glissé dans la création est ignoré : le contact naît dans le workspace du contexte", async () => {
    actAs("admin");
    const email = newEmail();
    const result = await createContactAction({
      email,
      pipelineStageId: a.stageIds[0],
      workspaceId: b.workspaceId,
      sourceId: b.sourceId,
    });
    expect(result.success).toBe(true);
    const [row] = await db.select().from(contacts).where(eq(contacts.email, email));
    expect(row?.workspaceId).toBe(a.workspaceId);
    expect(row?.sourceId).toBe(a.sourceId);
    expect(await countOf(b.workspaceId)).toBe(1);
  });

  it("normalise l'e-mail avant écriture et détecte le doublon", async () => {
    actAs("editor");
    const email = newEmail();
    const first = await createContactAction({ email: `  ${email.toUpperCase()} `, pipelineStageId: a.stageIds[0] });
    expect(first.success).toBe(true);
    const second = await createContactAction({ email, pipelineStageId: a.stageIds[0] });
    expect(second).toMatchObject({ success: false, code: "DUPLICATE" });
    if (first.success && !second.success) expect(second.details?.existingContactId).toBe(first.data.id);
    else throw new Error("Scénario inattendu");
  });
});

describe("rôles", () => {
  it.each(writeActions)("viewer : $name -> FORBIDDEN, aucun effet", async ({ run }) => {
    actAs("viewer");
    const result = await run(contactA);
    expect(result).toEqual({ success: false, error: RESULT_MESSAGES.FORBIDDEN, code: "FORBIDDEN" });
    expect(await countOf(a.workspaceId)).toBe(1);
    expect((await db.select().from(contacts).where(eq(contacts.id, contactA)))[0]?.firstName).toBeNull();
    expect(await db.select().from(interactions).where(eq(interactions.workspaceId, a.workspaceId))).toHaveLength(0);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("viewer : deleteContactAction -> FORBIDDEN, contact conservé", async () => {
    actAs("viewer");
    expect(await deleteContactAction({ id: contactA })).toMatchObject({ success: false, code: "FORBIDDEN" });
    expect(await countOf(a.workspaceId)).toBe(1);
  });

  it.each(writeActions)("editor : $name -> autorisé", async ({ run }) => {
    actAs("editor");
    const result = await run(contactA);
    expect(result.success).toBe(true);
    expect(revalidatePath).toHaveBeenCalled();
  });

  it("editor : deleteContactAction -> FORBIDDEN, contact conservé", async () => {
    actAs("editor");
    expect(await deleteContactAction({ id: contactA })).toEqual({
      success: false,
      error: RESULT_MESSAGES.FORBIDDEN,
      code: "FORBIDDEN",
    });
    expect(await countOf(a.workspaceId)).toBe(1);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("admin : toutes les écritures y compris la suppression", async () => {
    actAs("admin");
    for (const { run } of writeActions) expect((await run(contactA)).success).toBe(true);
    expect(await deleteContactAction({ id: contactA })).toEqual({ success: true, data: { id: contactA } });
    expect((await db.select().from(contacts).where(eq(contacts.id, contactA))).length).toBe(0);
  });

  it("le rôle est contrôlé AVANT la lecture de la ressource : viewer visant un contact de B -> FORBIDDEN", async () => {
    actAs("viewer");
    for (const { run } of writeActions) expect(await run(contactB)).toMatchObject({ code: "FORBIDDEN" });
    expect(await deleteContactAction({ id: contactB })).toMatchObject({ code: "FORBIDDEN" });
    actAs("editor");
    expect(await deleteContactAction({ id: contactB })).toMatchObject({ code: "FORBIDDEN" });
    expect(await countOf(b.workspaceId)).toBe(1);
  });

  it("admin de A visant un contact de B -> NOT_FOUND, B inchangé", async () => {
    actAs("admin");
    const before = (await db.select().from(contacts).where(eq(contacts.id, contactB)))[0];
    for (const run of [
      () => updateContactAction({ id: contactB, patch: { firstName: "X" } }),
      () => updateContactNotesAction({ id: contactB, notes: "x" }),
      () => changeContactStageAction({ id: contactB, pipelineStageId: a.stageIds[1] }),
      () => addTagToContactAction({ contactId: contactB, tagId: a.tagIds[0] }),
      () => deleteContactAction({ id: contactB }),
    ]) {
      expect(await run()).toEqual({ success: false, error: RESULT_MESSAGES.NOT_FOUND, code: "NOT_FOUND" });
    }
    expect((await db.select().from(contacts).where(eq(contacts.id, contactB)))[0]).toEqual(before);
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});

describe("revalidation et erreurs", () => {
  it("revalidatePath est appelé après un succès", async () => {
    actAs("admin");
    const result = await updateContactNotesAction({ id: contactA, notes: "ok" });
    expect(result.success).toBe(true);
    expect(revalidatePath).toHaveBeenCalledWith("/contacts");
  });

  it("revalidatePath n'est pas appelé après un échec métier (DUPLICATE, NOT_FOUND)", async () => {
    actAs("admin");
    const email = newEmail();
    await createContactAction({ email, pipelineStageId: a.stageIds[0] });
    revalidatePath.mockClear();
    expect(await createContactAction({ email, pipelineStageId: a.stageIds[0] })).toMatchObject({ code: "DUPLICATE" });
    expect(await updateContactNotesAction({ id: UNKNOWN_ID, notes: "x" })).toMatchObject({ code: "NOT_FOUND" });
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("une panne interne -> INTERNAL générique : ni trace, ni message interne, ni revalidation", async () => {
    actAs("admin");
    const secret = 'relation "contacts" SECRET_INTERNAL select * from';
    vi.spyOn(db, "transaction").mockRejectedValue(new Error(secret));
    const result = await createContactAction({ email: newEmail(), pipelineStageId: a.stageIds[0] });
    expect(result).toEqual({ success: false, error: RESULT_MESSAGES.INTERNAL, code: "INTERNAL" });
    const serialized = JSON.stringify(result);
    expect(serialized).not.toContain("SECRET_INTERNAL");
    expect(serialized).not.toMatch(/stack|at .*\(|\.ts:|select \*/i);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("toute réponse d'échec n'expose que les champs success/error/code/details avec un message générique", async () => {
    actAs("viewer");
    const results = [await deleteContactAction({ id: contactA }), await createContactAction(null)];
    actAs(null);
    results.push(await deleteContactAction({ id: contactA }));
    for (const r of results) {
      expect(Object.keys(r).every((k) => ["success", "error", "code", "details"].includes(k))).toBe(true);
      expect(!r.success && Object.values(RESULT_MESSAGES).includes(r.error)).toBe(true);
    }
  });
});
