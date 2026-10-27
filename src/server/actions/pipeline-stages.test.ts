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

import {
  createPipelineStageAction,
  deletePipelineStageAction,
  reorderPipelineStagesAction,
  updatePipelineStageAction,
} from "./pipeline-stages";

let a: TestWorkspace;

function actAs(role: WorkspaceRole | null) {
  getWorkspaceContext.mockResolvedValue(role ? a.ctx(role) : null);
}

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  revalidatePath.mockReset();
  a = await createTestWorkspace("a");
});
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup();
});

describe("rôles autorisés", () => {
  it("admin : création, renommage, réordonnancement et suppression", async () => {
    actAs("admin");
    const created = await createPipelineStageAction({ name: `Étape ${uniqueSuffix()}`, color: "#112233" });
    expect(created.success).toBe(true);
    if (!created.success) return;

    const renamed = await updatePipelineStageAction({ id: a.stageIds[1], name: "Appelé" });
    expect(renamed.success).toBe(true);

    const reordered = await reorderPipelineStagesAction({ orderedIds: [created.data.id, ...a.stageIds] });
    expect(reordered.success).toBe(true);

    const deleted = await deletePipelineStageAction({ id: a.stageIds[4] });
    expect(deleted.success).toBe(true);
  });
});

describe("rôles refusés", () => {
  it.each(["editor", "viewer"] as const)("%s : FORBIDDEN sur toutes les actions de configuration", async (role) => {
    actAs(role);
    const attempts = [
      createPipelineStageAction({ name: `Étape ${uniqueSuffix()}` }),
      updatePipelineStageAction({ id: a.stageIds[1], name: "Appelé" }),
      reorderPipelineStagesAction({ orderedIds: [...a.stageIds] }),
      deletePipelineStageAction({ id: a.stageIds[4] }),
    ];
    for (const result of await Promise.all(attempts)) {
      expect(result.success).toBe(false);
      if (!result.success) expect(result.code).toBe("FORBIDDEN");
    }
  });

  it("sans session : UNAUTHORIZED", async () => {
    actAs(null);
    const result = await createPipelineStageAction({ name: "Étape" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("UNAUTHORIZED");
  });
});

describe("validation et revalidation", () => {
  it("refuse un nom vide (VALIDATION)", async () => {
    actAs("admin");
    const result = await createPipelineStageAction({ name: "   " });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("VALIDATION");
  });

  it("refuse une couleur invalide (VALIDATION)", async () => {
    actAs("admin");
    const result = await createPipelineStageAction({ name: "Étape", color: "rouge" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("VALIDATION");
  });

  it("revalide les écrans concernés après une écriture réussie", async () => {
    actAs("admin");
    const result = await createPipelineStageAction({ name: `Étape ${uniqueSuffix()}` });
    expect(result.success).toBe(true);
    expect(revalidatePath).toHaveBeenCalledWith("/parametres/etapes");
    expect(revalidatePath).toHaveBeenCalledWith("/parcours");
    expect(revalidatePath).toHaveBeenCalledWith("/contacts");
  });
});
