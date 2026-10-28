import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import { contacts, sources } from "@/db/schema";
import { db } from "@/lib/db";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

const { getWorkspaceContext, revalidatePath } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath }));

import { exportContactsAction, importContactsBatchAction, startContactImportAction } from "./import";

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

const rowsOf = () => [{ line: 2, email: `n-${uniqueSuffix()}@test.invalid` }];

async function countImportSources(): Promise<number> {
  const rows = await db
    .select({ id: sources.id, type: sources.type })
    .from(sources)
    .where(eq(sources.workspaceId, a.workspaceId));
  return rows.filter((r) => r.type === "manual_import").length;
}

describe("ISO-31 / ISO-37 : rôles et authentification", () => {
  it("non authentifié -> UNAUTHORIZED sur les trois actions", async () => {
    actAs(null);
    expect(await startContactImportAction({ fileName: "a.csv" })).toMatchObject({ code: "UNAUTHORIZED" });
    expect(await importContactsBatchAction({ sourceId: a.sourceId, rows: rowsOf() })).toMatchObject({
      code: "UNAUTHORIZED",
    });
    expect(await exportContactsAction({})).toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("viewer : import refusé (FORBIDDEN), aucune écriture ; export autorisé", async () => {
    actAs("editor");
    const started = await startContactImportAction({ fileName: "a.csv" });
    if (!started.success) throw new Error("échec");
    const importsBefore = await countImportSources();
    revalidatePath.mockReset();

    actAs("viewer");
    expect(await startContactImportAction({ fileName: "a.csv" })).toMatchObject({ success: false, code: "FORBIDDEN" });
    expect(await countImportSources()).toBe(importsBefore);
    const batch = await importContactsBatchAction({ sourceId: started.data.sourceId, rows: rowsOf() });
    expect(batch).toMatchObject({ success: false, code: "FORBIDDEN" });
    const written = await db.select({ id: contacts.id }).from(contacts).where(eq(contacts.workspaceId, a.workspaceId));
    expect(written).toHaveLength(0);
    expect(revalidatePath).not.toHaveBeenCalled();

    await insertTestContact(a, { stageId: a.stageIds[0] });
    expect(await exportContactsAction({})).toMatchObject({ success: true, data: { count: 1 } });
  });

  it("editor : import nominal et revalidation de /contacts", async () => {
    actAs("editor");
    const started = await startContactImportAction({ fileName: "a.csv" });
    if (!started.success) throw new Error("échec");
    const result = await importContactsBatchAction({ sourceId: started.data.sourceId, rows: rowsOf() });
    expect(result).toEqual({ success: true, data: { created: 1, duplicates: 0, errors: [] } });
    expect(revalidatePath).toHaveBeenCalledWith("/contacts");
  });
});

describe("validation", () => {
  it("lot de 501 lignes, ligne sans numéro, sélection d'export vide, entrée absurde -> VALIDATION", async () => {
    actAs("editor");
    const rows = Array.from({ length: 501 }, (_, i) => ({ line: i + 2, email: `x${i}@test.invalid` }));
    expect(await importContactsBatchAction({ sourceId: a.sourceId, rows })).toMatchObject({ code: "VALIDATION" });
    expect(await importContactsBatchAction({ sourceId: a.sourceId, rows: [{ email: "a@b.fr" }] })).toMatchObject({
      code: "VALIDATION",
    });
    expect(await exportContactsAction({ ids: [] })).toMatchObject({ code: "VALIDATION" });
    expect(await startContactImportAction("n'importe quoi")).toMatchObject({ code: "VALIDATION" });
  });
});

describe("exportContactsAction : filtre", () => {
  it("exporte les résultats du filtre, viewer autorisé ; ids + filter -> VALIDATION", async () => {
    await insertTestContact(a, { email: "cherche-moi@test.invalid" });
    await insertTestContact(a, { email: "autre@test.invalid" });
    actAs("viewer");
    const result = await exportContactsAction({ filter: { q: "cherche" } });
    expect(result).toMatchObject({ success: true, data: { count: 1 } });
    expect(await exportContactsAction({ filter: { q: "x".repeat(101) } })).toMatchObject({ code: "VALIDATION" });
    expect(await exportContactsAction({ ids: ["00000000-0000-4000-8000-000000000001"], filter: {} })).toMatchObject({
      code: "VALIDATION",
    });
  });
});
