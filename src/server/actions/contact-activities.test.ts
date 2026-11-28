import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

const { getWorkspaceContext, revalidatePath } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath }));

import { addContactNoteAction, listContactActivitiesAction } from "./contact-activities";

let a: TestWorkspace;
let b: TestWorkspace;
let contactId: string;

function actAs(ws: TestWorkspace, role: WorkspaceRole | null) {
  getWorkspaceContext.mockResolvedValue(role ? ws.ctx(role) : null);
}

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  revalidatePath.mockReset();
  a = await createTestWorkspace("a");
  b = await createTestWorkspace("b");
  contactId = (await insertTestContact(a)).id;
});
afterEach(cleanup);

describe("fil d'activité : rôles", () => {
  it("non authentifié -> UNAUTHORIZED", async () => {
    actAs(a, null);
    expect(await addContactNoteAction({ contactId, content: "x" })).toMatchObject({ code: "UNAUTHORIZED" });
    expect(await listContactActivitiesAction({ contactId })).toMatchObject({ code: "UNAUTHORIZED" });
  });

  it.each(["admin", "editor"] as const)("%s peut ajouter une note (revalidation de la fiche)", async (role) => {
    actAs(a, role);
    const result = await addContactNoteAction({ contactId, content: "  Rappeler lundi  " });
    expect(result).toMatchObject({ success: true, data: { type: "note", content: "Rappeler lundi" } });
    expect(revalidatePath).toHaveBeenCalledWith("/contacts/[id]", "page");
  });

  it("viewer : écriture refusée (FORBIDDEN), lecture autorisée", async () => {
    actAs(a, "viewer");
    expect(await addContactNoteAction({ contactId, content: "x" })).toMatchObject({ code: "FORBIDDEN" });
    expect(revalidatePath).not.toHaveBeenCalled();
    const list = await listContactActivitiesAction({ contactId });
    expect(list).toMatchObject({ success: true, data: { items: [] } });
  });
});

describe("fil d'activité : validation et isolation", () => {
  beforeEach(() => actAs(a, "editor"));

  it("note vide, trop longue, identifiant invalide -> VALIDATION, rien n'est écrit", async () => {
    expect(await addContactNoteAction({ contactId, content: "   " })).toMatchObject({ code: "VALIDATION" });
    expect(await addContactNoteAction({ contactId, content: "x".repeat(5001) })).toMatchObject({ code: "VALIDATION" });
    expect(await addContactNoteAction({ contactId: "nope", content: "x" })).toMatchObject({ code: "VALIDATION" });
    expect(await addContactNoteAction({ contactId })).toMatchObject({ code: "VALIDATION" });
    expect(await listContactActivitiesAction({ contactId })).toMatchObject({ data: { items: [] } });
  });

  it("note de séance : la sorte est transmise, une sorte inconnue est refusée", async () => {
    expect(await addContactNoteAction({ contactId, content: "Séance 1", kind: "session" })).toMatchObject({
      success: true,
      data: { metadata: { kind: "session" } },
    });
    expect(await addContactNoteAction({ contactId, content: "x", kind: "autre" })).toMatchObject({
      code: "VALIDATION",
    });
  });

  it("un workspaceId injecté est ignoré : la note va dans le workspace de la session", async () => {
    const result = await addContactNoteAction({ contactId, content: "ok", workspaceId: b.workspaceId });
    expect(result.success).toBe(true);
    actAs(b, "admin");
    expect(await listContactActivitiesAction({ contactId })).toMatchObject({ code: "NOT_FOUND" });
  });

  it("depuis le workspace B, le contact de A est introuvable (lecture et écriture)", async () => {
    actAs(b, "admin");
    expect(await addContactNoteAction({ contactId, content: "intrusion" })).toMatchObject({ code: "NOT_FOUND" });
    expect(await listContactActivitiesAction({ contactId })).toMatchObject({ code: "NOT_FOUND" });
  });
});
