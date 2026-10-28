import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

const { getWorkspaceContext, revalidatePath } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath }));

import { createTagAction, deleteTagAction, listTagsWithCountAction, updateTagAction } from "./tags";

let a: TestWorkspace;

function actAs(role: WorkspaceRole | null) {
  getWorkspaceContext.mockResolvedValue(role ? a.ctx(role) : null);
}

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  revalidatePath.mockReset();
  a = await createTestWorkspace("a");
});
afterEach(cleanup);

describe("étiquettes : rôles", () => {
  it("non authentifié -> UNAUTHORIZED partout", async () => {
    actAs(null);
    expect(await listTagsWithCountAction()).toMatchObject({ code: "UNAUTHORIZED" });
    expect(await createTagAction({ name: "x" })).toMatchObject({ code: "UNAUTHORIZED" });
    expect(await updateTagAction({ id: a.tagIds[0], name: "x" })).toMatchObject({ code: "UNAUTHORIZED" });
    expect(await deleteTagAction({ id: a.tagIds[0] })).toMatchObject({ code: "UNAUTHORIZED" });
  });

  it.each(["editor", "viewer"] as const)("%s : écritures refusées (FORBIDDEN), rien ne change", async (role) => {
    actAs(role);
    expect(await createTagAction({ name: `T-${uniqueSuffix()}` })).toMatchObject({ code: "FORBIDDEN" });
    expect(await updateTagAction({ id: a.tagIds[0], name: "x" })).toMatchObject({ code: "FORBIDDEN" });
    expect(await deleteTagAction({ id: a.tagIds[0] })).toMatchObject({ code: "FORBIDDEN" });
    expect(revalidatePath).not.toHaveBeenCalled();
    actAs("admin");
    const list = await listTagsWithCountAction();
    expect(list.success && list.data).toHaveLength(3);
  });

  it("lecture de la liste : tous les rôles", async () => {
    for (const role of ["admin", "editor", "viewer"] as const) {
      actAs(role);
      expect(await listTagsWithCountAction()).toMatchObject({ success: true });
    }
  });

  it("admin : création, renommage, suppression, avec revalidation", async () => {
    actAs("admin");
    const created = await createTagAction({ name: "VIP", color: "#123456" });
    expect(created).toMatchObject({ success: true, data: { name: "VIP", color: "#123456" } });
    if (!created.success) return;
    expect(await updateTagAction({ id: created.data.id, name: "VIP+" })).toMatchObject({ success: true });
    expect(await deleteTagAction({ id: created.data.id })).toEqual({
      success: true,
      data: { id: created.data.id, removedLinks: 0 },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/parametres/etiquettes");
    expect(revalidatePath).toHaveBeenCalledWith("/contacts");
  });
});

describe("étiquettes : validation et erreurs", () => {
  beforeEach(() => actAs("admin"));

  it("entrée invalide -> VALIDATION (nom vide, trop long, couleur, aucun changement, workspaceId injecté)", async () => {
    expect(await createTagAction({ name: " " })).toMatchObject({ code: "VALIDATION" });
    expect(await createTagAction({ name: "x".repeat(51) })).toMatchObject({ code: "VALIDATION" });
    expect(await createTagAction({ name: "ok", color: "bleu" })).toMatchObject({ code: "VALIDATION" });
    expect(await createTagAction({ name: "ok", workspaceId: a.workspaceId })).toMatchObject({ code: "VALIDATION" });
    expect(await updateTagAction({ id: a.tagIds[0] })).toMatchObject({ code: "VALIDATION" });
    expect(await deleteTagAction({ id: "pas-un-uuid" })).toMatchObject({ code: "VALIDATION" });
    expect(await createTagAction(undefined)).toMatchObject({ code: "VALIDATION" });
  });

  it("doublon insensible à la casse -> NAME_TAKEN", async () => {
    expect(await createTagAction({ name: "CHAUD" })).toMatchObject({ code: "NAME_TAKEN" });
  });
});
