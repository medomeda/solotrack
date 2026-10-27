// Intégration (base blm_test) : import par lots et export, avec isolation inter-workspace (ISO-14, ISO-15, ISO-16).
import { and, eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, interactions, pipelineStages, sources } from "@/db/schema";
import { db } from "@/lib/db";
import type { ImportBatchReport } from "@/server/schemas/contact-import";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

import { exportContacts } from "./contact-export";
import { formatImportSourceName, importContactsBatch, startContactImport } from "./contact-import";

let a: TestWorkspace;
let b: TestWorkspace;

beforeEach(async () => {
  a = await createTestWorkspace("a");
  b = await createTestWorkspace("b");
});
afterEach(cleanup);

const mail = (label: string) => `${label}-${uniqueSuffix()}@test.invalid`;

async function start(ws: TestWorkspace): Promise<string> {
  const result = await startContactImport(ws.ctx(), { fileName: "contacts.csv" });
  if (!result.success) throw new Error("Démarrage d'import échoué");
  return result.data.sourceId;
}

async function runBatch(
  ws: TestWorkspace,
  sourceId: string,
  rows: Array<{ line: number; email: string; firstName?: string; lastName?: string; phone?: string }>,
): Promise<ImportBatchReport> {
  const result = await importContactsBatch(ws.ctx(), { sourceId, rows });
  if (!result.success) throw new Error(`Lot refusé : ${result.code}`);
  return result.data;
}

describe("startContactImport", () => {
  it("crée une source manual_import nommée avec la date, et suffixe le nom en cas de collision", async () => {
    const first = await startContactImport(a.ctx(), { fileName: "x.csv" });
    const second = await startContactImport(a.ctx(), { fileName: "x.csv" });
    if (!first.success || !second.success) throw new Error("échec");
    expect(first.data.sourceName).toMatch(/^Import manuel du \d{2}\/\d{2}\/\d{4} \d{2}:\d{2}( \(\d+\))?$/);
    expect(second.data.sourceName).not.toBe(first.data.sourceName);
    const [row] = await db.select().from(sources).where(eq(sources.id, first.data.sourceId));
    expect(row?.type).toBe("manual_import");
    expect(row?.workspaceId).toBe(a.workspaceId);
  });

  it("formate la date en heure de Paris", () => {
    expect(formatImportSourceName(new Date("2026-10-22T12:32:00Z"))).toBe("Import manuel du 22/10/2026 14:32");
  });

  it("workspace sans étape -> NO_STAGE et aucune source créée", async () => {
    await db.delete(pipelineStages).where(eq(pipelineStages.workspaceId, a.workspaceId));
    const result = await startContactImport(a.ctx(), { fileName: "x.csv" });
    expect(result).toMatchObject({ success: false, code: "NO_STAGE" });
    const imports = await db
      .select({ id: sources.id })
      .from(sources)
      .where(and(eq(sources.workspaceId, a.workspaceId), eq(sources.type, "manual_import")));
    expect(imports).toHaveLength(0);
  });
});

describe("importContactsBatch", () => {
  it("nominal : créés + doublons + erreurs = lignes envoyées ; email invalide ne bloque pas le reste", async () => {
    const existing = await insertTestContact(a, { stageId: a.stageIds[0] });
    const sourceId = await start(a);
    const fresh = mail("neuf");
    const rows = [
      { line: 2, email: `  ${fresh.toUpperCase()} `, firstName: "Hélène", lastName: "N'Diaye" },
      { line: 3, email: "pas-un-email" },
      { line: 4, email: existing.email.toUpperCase() }, // doublon de la base (casse différente)
      { line: 5, email: fresh }, // doublon interne au lot
      { line: 6, email: mail("autre"), phone: "0102030405" },
      { line: 7, email: "" },
    ];
    const report = await runBatch(a, sourceId, rows);

    expect(report.created).toBe(2);
    expect(report.duplicates).toBe(2);
    expect(report.errors.map((e) => e.line)).toEqual([3, 7]);
    expect(report.errors.every((e) => e.reason.length > 0)).toBe(true);
    expect(report.created + report.duplicates + report.errors.length).toBe(rows.length);

    const [created] = await db
      .select()
      .from(contacts)
      .where(and(eq(contacts.workspaceId, a.workspaceId), eq(contacts.email, fresh)));
    expect(created).toMatchObject({
      firstName: "Hélène",
      lastName: "N'Diaye",
      sourceId,
      pipelineStageId: a.stageIds[0],
      consentAt: null,
      consentSource: null,
      type: "prospect",
    });
  });

  it("une Activité contact_created (origin import) par contact inséré, aucune pour les doublons", async () => {
    const existing = await insertTestContact(a, { stageId: a.stageIds[0] });
    const sourceId = await start(a);
    const report = await runBatch(a, sourceId, [
      { line: 2, email: mail("x") },
      { line: 3, email: mail("y") },
      { line: 4, email: existing.email },
    ]);
    expect(report.created).toBe(2);
    const imported = await db.select({ id: contacts.id }).from(contacts).where(eq(contacts.sourceId, sourceId));
    expect(imported).toHaveLength(2);
    const activities = await db
      .select()
      .from(interactions)
      .where(
        and(
          eq(interactions.workspaceId, a.workspaceId),
          inArray(
            interactions.contactId,
            imported.map((c) => c.id),
          ),
        ),
      );
    expect(activities).toHaveLength(2);
    expect(activities.every((i) => i.type === "contact_created")).toBe(true);
    expect(activities.every((i) => (i.metadata as { origin?: string }).origin === "import")).toBe(true);
    const onExisting = await db.select().from(interactions).where(eq(interactions.contactId, existing.id));
    expect(onExisting).toHaveLength(0);
  });

  it("doublon de la base : contact existant non modifié ; rejeu : 0 créé", async () => {
    const email = mail("exist");
    await insertTestContact(a, { email, stageId: a.stageIds[1] });
    const sourceId = await start(a);
    const report = await runBatch(a, sourceId, [{ line: 2, email, firstName: "Autre" }]);
    expect(report).toEqual({ created: 0, duplicates: 1, errors: [] });
    const [row] = await db.select().from(contacts).where(eq(contacts.email, email));
    expect(row).toMatchObject({ firstName: null, sourceId: null, pipelineStageId: a.stageIds[1] });

    const rows = [{ line: 2, email: mail("r") }];
    expect((await runBatch(a, sourceId, rows)).created).toBe(1);
    expect(await runBatch(a, sourceId, rows)).toEqual({ created: 0, duplicates: 1, errors: [] });
  });

  it("utilise la première étape par position", async () => {
    const first = a.stageIds[0];
    const last = a.stageIds[a.stageIds.length - 1];
    await db.update(pipelineStages).set({ position: 1000 }).where(eq(pipelineStages.id, first));
    await db.update(pipelineStages).set({ position: -1 }).where(eq(pipelineStages.id, last));
    const email = mail("pos");
    await runBatch(a, await start(a), [{ line: 2, email }]);
    const [row] = await db.select().from(contacts).where(eq(contacts.email, email));
    expect(row?.pipelineStageId).toBe(last);
  });

  it("ISO-14 : mêmes e-mails dans B -> créés dans A, jamais comptés comme doublons, B intact", async () => {
    const shared = [mail("s1"), mail("s2"), mail("s3")];
    for (const email of shared) await insertTestContact(b, { email, stageId: b.stageIds[0] });
    const before = await db.select().from(contacts).where(eq(contacts.workspaceId, b.workspaceId));

    const report = await runBatch(
      a,
      await start(a),
      shared.map((email, i) => ({ line: i + 2, email })),
    );
    expect(report).toEqual({ created: 3, duplicates: 0, errors: [] });

    const after = await db.select().from(contacts).where(eq(contacts.workspaceId, b.workspaceId));
    expect(after).toEqual(before);
    const inA = await db.select({ id: contacts.id }).from(contacts).where(eq(contacts.workspaceId, a.workspaceId));
    expect(inA).toHaveLength(3);
  });

  it("ISO-15 : e-mail dans A et B -> doublon vis-à-vis de A uniquement", async () => {
    const both = mail("both");
    const onlyB = mail("onlyb");
    await insertTestContact(a, { email: both, stageId: a.stageIds[0] });
    await insertTestContact(b, { email: both, stageId: b.stageIds[0] });
    await insertTestContact(b, { email: onlyB, stageId: b.stageIds[0] });
    const report = await runBatch(a, await start(a), [
      { line: 2, email: both },
      { line: 3, email: onlyB },
    ]);
    expect(report).toEqual({ created: 1, duplicates: 1, errors: [] });
  });

  it("refuse la source d'un autre workspace (NOT_FOUND) sans rien écrire", async () => {
    const foreignSource = await start(b);
    const result = await importContactsBatch(a.ctx(), {
      sourceId: foreignSource,
      rows: [{ line: 2, email: mail("z") }],
    });
    expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    const inA = await db.select({ id: contacts.id }).from(contacts).where(eq(contacts.workspaceId, a.workspaceId));
    expect(inA).toHaveLength(0);
  });

  it("refuse une source qui n'est pas de type manual_import (celle de Saisie manuelle)", async () => {
    const result = await importContactsBatch(a.ctx(), { sourceId: a.sourceId, rows: [{ line: 2, email: mail("z") }] });
    expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
  });

  it("workspace sans étape -> NO_STAGE", async () => {
    const sourceId = await start(a);
    await db.delete(pipelineStages).where(eq(pipelineStages.workspaceId, a.workspaceId));
    const result = await importContactsBatch(a.ctx(), { sourceId, rows: [{ line: 2, email: mail("z") }] });
    expect(result).toMatchObject({ success: false, code: "NO_STAGE" });
  });

  it("lot de 500 lignes accepté ; 501 refusé par le service lui-même", async () => {
    const sourceId = await start(a);
    const rows = (n: number) => Array.from({ length: n }, (_, i) => ({ line: i + 2, email: mail(`l${i}`) }));
    expect((await runBatch(a, sourceId, rows(500))).created).toBe(500);
    const tooMany = await importContactsBatch(a.ctx(), { sourceId, rows: rows(501) });
    expect(tooMany).toMatchObject({ success: false, code: "VALIDATION" });
  });
});

describe("exportContacts", () => {
  it("ISO-16 : tout / sélection avec un identifiant de B -> CSV limité à A", async () => {
    const mine = await insertTestContact(a, { email: mail("mine"), stageId: a.stageIds[0] });
    const foreign = await insertTestContact(b, { email: mail("foreign"), stageId: b.stageIds[0] });

    const all = await exportContacts(a.ctx("viewer"), {});
    if (!all.success) throw new Error("échec");
    expect(all.data.count).toBe(1);
    expect(all.data.csv).toContain(mine.email);
    expect(all.data.csv).not.toContain(foreign.email);

    const selection = await exportContacts(a.ctx(), { ids: [mine.id, foreign.id] });
    if (!selection.success) throw new Error("échec");
    expect(selection.data.count).toBe(1);
    expect(selection.data.csv).not.toContain(foreign.email);

    const onlyForeign = await exportContacts(a.ctx(), { ids: [foreign.id] });
    if (!onlyForeign.success) throw new Error("échec");
    expect(onlyForeign.data.count).toBe(0);
  });

  it("colonnes, accents, neutralisation des formules, échappement et BOM", async () => {
    const email = mail("exp");
    const { id } = await insertTestContact(a, { email, stageId: a.stageIds[0] });
    await db
      .update(contacts)
      .set({ firstName: "=HYPERLINK(1)", lastName: 'Zoë; "Müller"', phone: "+33612345678" })
      .where(eq(contacts.id, id));
    const result = await exportContacts(a.ctx(), { ids: [id] });
    if (!result.success) throw new Error("échec");
    const lines = result.data.csv.split("\r\n");
    expect(lines[0]).toBe("﻿Prénom;Nom;E-mail;Téléphone;Type;Étape;Origine;Étiquettes;Score;Créé le");
    expect(lines[1]).toContain(`'=HYPERLINK(1);"Zoë; ""Müller""";${email};'+33612345678;Prospect;`);
    expect(lines[1]).toMatch(/;0;\d{2}\/\d{2}\/\d{4}$/);
    expect(result.data.hasMoreRows).toBe(false);
  });
});
