import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import { contactTags } from "@/db/schema";
import { db } from "@/lib/db";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

const { getWorkspaceContext, revalidatePath } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath }));

import { bulkAddTagAction, bulkChangeStageAction } from "./contact-bulk";

let a: TestWorkspace;
let contactId: string;

function actAs(role: WorkspaceRole | null) {
  getWorkspaceContext.mockResolvedValue(role ? a.ctx(role) : null);
}

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  revalidatePath.mockReset();
  a = await createTestWorkspace("a");
  contactId = (await insertTestContact(a, { stageId: a.stageIds[0] })).id;
});
afterEach(cleanup);

const tagInput = () => ({ tagId: a.tagIds[0], scope: { kind: "ids", ids: [contactId] } });
const stageInput = () => ({ stageId: a.stageIds[1], scope: { kind: "ids", ids: [contactId] } });

describe("actions groupées : rôles", () => {
  it("non authentifié -> UNAUTHORIZED", async () => {
    actAs(null);
    expect(await bulkAddTagAction(tagInput())).toMatchObject({ code: "UNAUTHORIZED" });
    expect(await bulkChangeStageAction(stageInput())).toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("viewer -> FORBIDDEN, rien n'est écrit", async () => {
    actAs("viewer");
    expect(await bulkAddTagAction(tagInput())).toMatchObject({ code: "FORBIDDEN" });
    expect(await bulkChangeStageAction(stageInput())).toMatchObject({ code: "FORBIDDEN" });
    expect(await db.select().from(contactTags).where(eq(contactTags.contactId, contactId))).toHaveLength(0);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it.each(["admin", "editor"] as const)("%s : autorisé, avec revalidation", async (role) => {
    actAs(role);
    expect(await bulkAddTagAction(tagInput())).toEqual({ success: true, data: { affected: 1, skipped: 0 } });
    expect(await bulkChangeStageAction(stageInput())).toEqual({ success: true, data: { affected: 1, skipped: 0 } });
    expect(revalidatePath).toHaveBeenCalledWith("/contacts");
    expect(revalidatePath).toHaveBeenCalledWith("/parcours");
  });
});

describe("actions groupées : validation", () => {
  beforeEach(() => actAs("editor"));

  it("entrées invalides -> VALIDATION", async () => {
    expect(await bulkAddTagAction({ tagId: a.tagIds[0], scope: { kind: "ids", ids: [] } })).toMatchObject({
      code: "VALIDATION",
    });
    expect(await bulkAddTagAction({ scope: { kind: "ids", ids: [contactId] } })).toMatchObject({ code: "VALIDATION" });
    expect(await bulkChangeStageAction({ stageId: a.stageIds[0], scope: { kind: "filter", query: {} } })).toMatchObject(
      { code: "VALIDATION" },
    );
    expect(await bulkChangeStageAction({ stageId: "x", scope: { kind: "ids", ids: [contactId] } })).toMatchObject({
      code: "VALIDATION",
    });
    expect(await bulkAddTagAction(null)).toMatchObject({ code: "VALIDATION" });
  });

  it("expectedCount erroné -> VALIDATION avec message de rechargement, sans revalidation", async () => {
    const result = await bulkChangeStageAction({
      stageId: a.stageIds[1],
      scope: { kind: "filter", query: {}, expectedCount: 7 },
    });
    expect(result).toMatchObject({ success: false, code: "VALIDATION", details: { currentCount: 1 } });
    expect(revalidatePath).not.toHaveBeenCalled();
  });
});
