// Export des résultats d'un filtre : même clause que la Liste, mêmes garde-fous que l'export existant.
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts } from "@/db/schema";
import { db } from "@/lib/db";
import { EXPORT_MAX_ROWS, exportContactsSchema } from "@/server/schemas/contact-import";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

import { exportContacts } from "./contact-export";

let ws: TestWorkspace;

beforeEach(async () => {
  ws = await createTestWorkspace("exp");
});
afterEach(cleanup);

describe("exportContactsSchema", () => {
  it("filter optionnel (défauts appliqués), exclusif avec ids", () => {
    const id = "00000000-0000-4000-8000-000000000001";
    expect(exportContactsSchema.parse({ filter: { q: "a" } }).filter).toMatchObject({ q: "a", types: [] });
    expect(exportContactsSchema.safeParse({ ids: [id], filter: {} }).success).toBe(false);
    expect(exportContactsSchema.safeParse({ filter: { types: ["x"] } }).success).toBe(false);
  });
});

describe("exportContacts avec filtre", () => {
  it("exporte exactement les résultats du filtre", async () => {
    await insertTestContact(ws, { email: "ok1@test.invalid", values: { type: "client" } });
    await insertTestContact(ws, { email: "ok2@test.invalid", values: { type: "client" } });
    await insertTestContact(ws, { email: "autre@test.invalid" });
    const filter = exportContactsSchema.parse({ filter: { types: ["client"] } }).filter;

    const result = await exportContacts(ws.ctx("viewer"), { filter });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.count).toBe(2);
    expect(result.data.hasMoreRows).toBe(false);
    expect(result.data.csv).toContain("ok1@test.invalid");
    expect(result.data.csv).not.toContain("autre@test.invalid");
  });

  it("neutralise les formules comme l'export classique", async () => {
    await insertTestContact(ws, { email: "f@test.invalid", values: { firstName: "=1+1" } });
    const filter = exportContactsSchema.parse({ filter: { q: "f@test" } }).filter;
    const result = await exportContacts(ws.ctx(), { filter });
    expect(result.success && result.data.csv).toContain("'=1+1");
  });

  it("plafond : au plus EXPORT_MAX_ROWS lignes, hasMoreRows vrai", async () => {
    const rows = Array.from({ length: EXPORT_MAX_ROWS + 1 }, (_, i) => ({
      workspaceId: ws.workspaceId,
      email: `max-${i}@test.invalid`,
    }));
    for (let i = 0; i < rows.length; i += 2000) await db.insert(contacts).values(rows.slice(i, i + 2000));
    const filter = exportContactsSchema.parse({ filter: { q: "max-" } }).filter;
    const result = await exportContacts(ws.ctx(), { filter });
    expect(result).toMatchObject({ success: true, data: { count: EXPORT_MAX_ROWS, hasMoreRows: true } });
  }, 60_000);
});
