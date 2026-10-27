// Intégration (base blm_test) : cas limites et tentatives d'abus de l'import (revue QA de l'épic 1.3).
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

import { exportContacts } from "./contact-export";
import { importContactsBatch, startContactImport } from "./contact-import";

let a: TestWorkspace;
let b: TestWorkspace;
beforeEach(async () => {
  a = await createTestWorkspace("edge-a");
  b = await createTestWorkspace("edge-b");
});
afterEach(cleanup);

async function start(ws: TestWorkspace): Promise<string> {
  const result = await startContactImport(ws.ctx(), { fileName: "x.csv" });
  if (!result.success) throw new Error("démarrage échoué");
  return result.data.sourceId;
}

describe("importContactsBatch : cas limites", () => {
  it("même e-mail avec casse et espaces différents dans un lot : un seul créé, les autres en doublon", async () => {
    const id = uniqueSuffix();
    const sourceId = await start(a);
    const result = await importContactsBatch(a.ctx(), {
      sourceId,
      rows: [
        { line: 2, email: `Dup-${id}@Test.Invalid` },
        { line: 3, email: `  dup-${id}@test.invalid  ` },
        { line: 4, email: `DUP-${id}@TEST.INVALID` },
      ],
    });
    expect(result).toMatchObject({ success: true, data: { created: 1, duplicates: 2, errors: [] } });
    const rows = await db
      .select({ email: contacts.email })
      .from(contacts)
      .where(eq(contacts.workspaceId, a.workspaceId));
    expect(rows).toEqual([{ email: `dup-${id}@test.invalid` }]);
  });

  it("e-mail avec retour à la ligne, tabulation ou trop long, champs trop longs : ligne rejetée, lot poursuivi", async () => {
    const sourceId = await start(a);
    const ok = `ok-${uniqueSuffix()}@test.invalid`;
    const result = await importContactsBatch(a.ctx(), {
      sourceId,
      rows: [
        { line: 2, email: "a@test.invalid\nBcc: x@test.invalid" },
        { line: 3, email: "a\t@test.invalid" },
        { line: 4, email: `${"x".repeat(300)}@test.invalid` },
        { line: 5, email: ok, firstName: "x".repeat(500) },
        { line: 6, email: ok, phone: "1".repeat(500) },
        { line: 7, email: ok },
      ],
    });
    if (!result.success) throw new Error(`lot refusé : ${result.code}`);
    expect(result.data.created).toBe(1);
    expect(result.data.errors.map((e) => e.line)).toEqual([2, 3, 4, 5, 6]);
  });

  it("types non-chaînes dans une ligne (null, nombre, tableau, objet) : ligne rejetée, pas d'exception", async () => {
    const sourceId = await start(a);
    const result = await importContactsBatch(a.ctx(), {
      sourceId,
      rows: [
        { line: 2, email: null },
        { line: 3, email: 42 },
        { line: 4, email: ["a@test.invalid"] },
        { line: 5, email: `ok-${uniqueSuffix()}@test.invalid`, firstName: { $ne: 1 } },
      ] as never,
    });
    expect(result).toMatchObject({ success: true, data: { created: 0 } });
  });

  it("workspaceId / type / pipelineStageId / leadScore injectés dans une ligne sont ignorés", async () => {
    const sourceId = await start(a);
    const email = `inj-${uniqueSuffix()}@test.invalid`;
    await importContactsBatch(a.ctx(), {
      sourceId,
      rows: [
        { line: 2, email, workspaceId: b.workspaceId, type: "client", pipelineStageId: b.stageIds[0], leadScore: 99 },
      ] as never,
    });
    const [row] = await db.select().from(contacts).where(eq(contacts.email, email));
    expect(row?.workspaceId).toBe(a.workspaceId);
    expect(row?.type).toBe("prospect");
    expect(row?.leadScore).toBe(0);
    expect(await db.select().from(contacts).where(eq(contacts.workspaceId, b.workspaceId))).toHaveLength(0);
  });

  it("caractère NUL dans un prénom : la ligne est rejetée sans faire échouer le lot", async () => {
    const sourceId = await start(a);
    const result = await importContactsBatch(a.ctx(), {
      sourceId,
      rows: [
        { line: 2, email: `nul-${uniqueSuffix()}@test.invalid`, firstName: "Jean\u0000" },
        { line: 3, email: `ok-${uniqueSuffix()}@test.invalid` },
      ],
    });
    expect(result).toMatchObject({ success: true, data: { created: 1 } });
  });

  it("source d'un autre workspace : NOT_FOUND, aucun contact ni Activité écrits", async () => {
    const foreignSource = await start(b);
    const result = await importContactsBatch(a.ctx(), {
      sourceId: foreignSource,
      rows: [{ line: 2, email: `x-${uniqueSuffix()}@test.invalid` }],
    });
    expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await db.select().from(contacts).where(eq(contacts.workspaceId, a.workspaceId))).toHaveLength(0);
    expect(await db.select().from(interactions).where(eq(interactions.workspaceId, a.workspaceId))).toHaveLength(0);
  });
});

describe("exportContacts : injection de formules à partir de données importées", () => {
  it("prénom, nom, téléphone et e-mail commençant par = + - @ sont neutralisés dans le CSV exporté", async () => {
    const sourceId = await start(a);
    const suffix = uniqueSuffix();
    await importContactsBatch(a.ctx(), {
      sourceId,
      rows: [
        {
          line: 2,
          email: `+boss-${suffix}@test.invalid`,
          firstName: '=HYPERLINK("http://x")',
          lastName: "@SUM(1)",
          phone: "-1+1",
        },
      ],
    });
    const result = await exportContacts(a.ctx(), {});
    if (!result.success) throw new Error("export échoué");
    expect(result.data.csv).toContain("'=HYPERLINK");
    expect(result.data.csv).toContain("'@SUM(1)");
    expect(result.data.csv).toContain("'-1+1");
    expect(result.data.csv).toContain(`'+boss-${suffix}@test.invalid`);
    expect(result.data.csv).not.toMatch(/(^|;|\r\n)=HYPERLINK/);
  });
});
