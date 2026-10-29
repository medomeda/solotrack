import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { cleanup, createTestWorkspace, type TestWorkspace } from "@/test/helpers";

const { getWorkspaceContext, revalidatePath } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  createSegmentAction,
  deleteSegmentAction,
  listSegmentsAction,
  renameSegmentAction,
  updateSegmentFiltersAction,
} from "./segments";

let a: TestWorkspace;
let b: TestWorkspace;

function actAs(ws: TestWorkspace, role: WorkspaceRole | null) {
  getWorkspaceContext.mockResolvedValue(role ? ws.ctx(role) : null);
}

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  revalidatePath.mockReset();
  a = await createTestWorkspace("a");
  b = await createTestWorkspace("b");
});
afterEach(cleanup);

describe("Segments : rôles", () => {
  it("non authentifié -> UNAUTHORIZED partout", async () => {
    actAs(a, null);
    expect(await listSegmentsAction()).toMatchObject({ code: "UNAUTHORIZED" });
    expect(await createSegmentAction({ name: "x", filters: { types: ["client"] } })).toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(await deleteSegmentAction({ id: a.tagIds[0] })).toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("entrée invalide -> VALIDATION (avant le contrôle de rôle)", async () => {
    actAs(a, "admin");
    expect(await createSegmentAction({ name: "", filters: { types: ["client"] } })).toMatchObject({
      code: "VALIDATION",
    });
    expect(await createSegmentAction({ name: "ok", filters: {} })).toMatchObject({ code: "VALIDATION" });
    expect(await renameSegmentAction({ id: "x", name: "ok" })).toMatchObject({ code: "VALIDATION" });
  });

  it.each(["editor", "viewer"] as const)("%s : écritures refusées (FORBIDDEN), lecture autorisée", async (role) => {
    actAs(a, "admin");
    const created = await createSegmentAction({ name: "Clients", filters: { types: ["client"] } });
    expect(created.success).toBe(true);
    if (!created.success) return;
    revalidatePath.mockReset();

    actAs(a, role);
    expect(await createSegmentAction({ name: "Autre", filters: { types: ["prospect"] } })).toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await renameSegmentAction({ id: created.data.id, name: "Renommé" })).toMatchObject({ code: "FORBIDDEN" });
    expect(await updateSegmentFiltersAction({ id: created.data.id, filters: { types: ["prospect"] } })).toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await deleteSegmentAction({ id: created.data.id })).toMatchObject({ code: "FORBIDDEN" });
    expect(revalidatePath).not.toHaveBeenCalled();

    const list = await listSegmentsAction();
    expect(list.success && list.data.map((s) => s.name)).toEqual(["Clients"]);
  });

  it("admin : création, renommage, remplacement, suppression, avec revalidation", async () => {
    actAs(a, "admin");
    const created = await createSegmentAction({ name: "Clients", filters: { types: ["client"] } });
    expect(created).toMatchObject({ success: true, data: { name: "Clients", contactCount: 0 } });
    if (!created.success) return;
    expect(revalidatePath).toHaveBeenCalledWith("/segments");
    expect(revalidatePath).toHaveBeenCalledWith("/contacts");

    expect(await renameSegmentAction({ id: created.data.id, name: "Mes clients" })).toMatchObject({
      success: true,
      data: { name: "Mes clients" },
    });
    expect(await updateSegmentFiltersAction({ id: created.data.id, filters: { createdWithinDays: 30 } })).toMatchObject(
      { success: true, data: { filters: { createdWithinDays: 30, types: [] } } },
    );
    expect(await deleteSegmentAction({ id: created.data.id })).toMatchObject({ success: true });
    const list = await listSegmentsAction();
    expect(list.success && list.data).toHaveLength(0);
  });

  it("un admin d'un autre workspace n'atteint pas les Segments de A", async () => {
    actAs(a, "admin");
    const created = await createSegmentAction({ name: "Clients", filters: { types: ["client"] } });
    if (!created.success) throw new Error("création refusée");

    actAs(b, "admin");
    expect(await renameSegmentAction({ id: created.data.id, name: "Piraté" })).toMatchObject({ code: "NOT_FOUND" });
    expect(await deleteSegmentAction({ id: created.data.id })).toMatchObject({ code: "NOT_FOUND" });
    const list = await listSegmentsAction();
    expect(list.success && list.data).toHaveLength(0);

    actAs(a, "viewer");
    const own = await listSegmentsAction();
    expect(own.success && own.data.map((s) => s.name)).toEqual(["Clients"]);
  });

  it("doublon à la casse près -> NAME_TAKEN avec message français", async () => {
    actAs(a, "admin");
    await createSegmentAction({ name: "Clients", filters: { types: ["client"] } });
    const dup = await createSegmentAction({ name: "CLIENTS", filters: { types: ["client"] } });
    expect(dup).toMatchObject({ success: false, code: "NAME_TAKEN" });
  });
});
