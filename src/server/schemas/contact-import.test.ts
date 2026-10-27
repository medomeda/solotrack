import { describe, expect, it } from "vitest";

import {
  exportContactsSchema,
  IMPORT_BATCH_MAX_ROWS,
  importContactsBatchSchema,
  importRowSchema,
  startContactImportSchema,
} from "./contact-import";

const SOURCE_ID = "00000000-0000-4000-8000-000000000001";

describe("importRowSchema", () => {
  it("normalise l'e-mail (trim + minuscules) et transforme les champs vides en null", () => {
    const parsed = importRowSchema.parse({ line: 2, email: "  Marie.DUPONT@Example.COM ", firstName: "  " });
    expect(parsed).toEqual({
      line: 2,
      email: "marie.dupont@example.com",
      firstName: null,
      lastName: null,
      phone: null,
    });
  });

  it.each(["", "   ", "sans-arobase", "a@b", "jean dupont@x.fr", "a@@b.fr"])("rejette l'e-mail %j", (email) => {
    expect(importRowSchema.safeParse({ line: 2, email }).success).toBe(false);
  });

  it("rejette un e-mail absent et un prénom trop long", () => {
    expect(importRowSchema.safeParse({ line: 2 }).success).toBe(false);
    expect(importRowSchema.safeParse({ line: 2, email: "a@b.fr", firstName: "x".repeat(101) }).success).toBe(false);
  });
});

describe("importContactsBatchSchema", () => {
  const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ line: i + 2, email: "a@b.fr" }));

  it("accepte un lot de 500 lignes et refuse 501 lignes ou un lot vide", () => {
    expect(
      importContactsBatchSchema.safeParse({ sourceId: SOURCE_ID, rows: rows(IMPORT_BATCH_MAX_ROWS) }).success,
    ).toBe(true);
    expect(
      importContactsBatchSchema.safeParse({ sourceId: SOURCE_ID, rows: rows(IMPORT_BATCH_MAX_ROWS + 1) }).success,
    ).toBe(false);
    expect(importContactsBatchSchema.safeParse({ sourceId: SOURCE_ID, rows: [] }).success).toBe(false);
  });

  it("refuse une source qui n'est pas un UUID et une ligne sans numéro", () => {
    expect(importContactsBatchSchema.safeParse({ sourceId: "1", rows: rows(1) }).success).toBe(false);
    expect(importContactsBatchSchema.safeParse({ sourceId: SOURCE_ID, rows: [{ email: "a@b.fr" }] }).success).toBe(
      false,
    );
  });
});

describe("autres schémas", () => {
  it("startContactImportSchema exige un nom de fichier", () => {
    expect(startContactImportSchema.safeParse({ fileName: "contacts.csv" }).success).toBe(true);
    expect(startContactImportSchema.safeParse({ fileName: "  " }).success).toBe(false);
  });

  it("exportContactsSchema : ids optionnels, mais jamais une sélection vide ni non UUID", () => {
    expect(exportContactsSchema.safeParse({}).success).toBe(true);
    expect(exportContactsSchema.safeParse({ ids: [SOURCE_ID] }).success).toBe(true);
    expect(exportContactsSchema.safeParse({ ids: [] }).success).toBe(false);
    expect(exportContactsSchema.safeParse({ ids: ["x"] }).success).toBe(false);
  });
});
