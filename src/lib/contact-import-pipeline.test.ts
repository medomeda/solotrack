// Intégration (base blm_test) : critère de fin de l'épic 1.3 — fichier de 5000 lignes, du texte CSV au rapport,
// par le vrai pipeline (lecture CSV -> association -> lots de 500 -> importContactsBatch).
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, interactions } from "@/db/schema";
import { mapRows, mergeReports, parseCsvText, reportTotal, suggestMapping } from "@/lib/contact-import-file";
import { runContactImport } from "@/lib/contact-import-runner";
import { db } from "@/lib/db";
import { importContactsBatch, startContactImport } from "@/server/services/contact-import";
import { cleanup, createTestWorkspace, type TestWorkspace } from "@/test/helpers";

let ws: TestWorkspace;
beforeEach(async () => {
  ws = await createTestWorkspace("pipeline");
});
afterEach(cleanup);

const TOTAL = 5000;
const INVALID = 50;
const DUPLICATES = 100;

/** CSV « Systeme.io » : séparateur « ; », accents, 100 doublons (casse différente), 50 e-mails invalides/manquants. */
function buildCsv(): { text: string; unique: number } {
  const lines = ["Prénom;Nom;E-mail;Téléphone"];
  for (let i = 0; i < TOTAL; i++) {
    const firstName = i % 2 === 0 ? "Éloïse" : "Jean-François";
    const lastName = i % 3 === 0 ? "N'Diaye" : "Dupré";
    let email = `pipeline-${i}@test.invalid`;
    if (i < INVALID) email = i % 2 === 0 ? `pas-un-email-${i}` : "";
    else if (i >= INVALID && i < INVALID + DUPLICATES) email = `PIPELINE-${i + DUPLICATES}@Test.Invalid `;
    lines.push(`${firstName};${lastName};${email};+33 6 00 00 ${String(i).padStart(4, "0")}`);
  }
  return { text: lines.join("\r\n"), unique: TOTAL - INVALID - DUPLICATES };
}

describe("critère de fin d'épic 1.3 : import de 5000 contacts", () => {
  it("5000 lignes : créés + doublons + erreurs = 5000, une Activité par contact créé, rapport exploitable", async () => {
    const { text, unique } = buildCsv();
    const started = performance.now();

    const parsed = parseCsvText(text);
    if (!parsed.ok) throw new Error("CSV illisible");
    expect(parsed.delimiter).toBe(";");
    expect(parsed.rows).toHaveLength(TOTAL);
    const mapped = mapRows(parsed.rows, suggestMapping(parsed.headers));
    expect(mapped.rejected).toHaveLength(INVALID);

    const batchSizes: number[] = [];
    const outcome = await runContactImport({
      fileName: "5000.csv",
      rows: mapped.valid,
      deps: {
        startImport: (input) => startContactImport(ws.ctx(), input),
        importBatch: (input) => {
          batchSizes.push(input.rows.length);
          return importContactsBatch(ws.ctx(), input);
        },
      },
    });
    const elapsedMs = performance.now() - started;

    expect(outcome.status).toBe("completed");
    expect(Math.max(...batchSizes)).toBeLessThanOrEqual(500);
    const report = mergeReports(outcome.report, { created: 0, duplicates: 0, errors: mapped.rejected });
    // Les doublons : 100 lignes dont l'adresse (normalisée) apparaît déjà plus loin dans le fichier
    expect(report.errors).toHaveLength(INVALID);
    expect(report.created).toBe(unique);
    expect(report.duplicates).toBe(DUPLICATES);
    expect(reportTotal(report)).toBe(TOTAL);
    // Numéros de ligne d'origine (en-tête = 1) : les 50 premières lignes de données sont les erreurs
    expect(report.errors[0]?.line).toBe(2);
    expect(report.errors.at(-1)?.line).toBe(INVALID + 1);

    const rows = await db
      .select({ id: contacts.id, email: contacts.email, firstName: contacts.firstName })
      .from(contacts)
      .where(eq(contacts.workspaceId, ws.workspaceId));
    expect(rows).toHaveLength(unique);
    expect(rows.every((row) => row.email === row.email.toLowerCase() && row.email === row.email.trim())).toBe(true);
    expect(rows.some((row) => row.firstName === "Éloïse")).toBe(true);
    const activities = await db
      .select({ id: interactions.id })
      .from(interactions)
      .where(eq(interactions.workspaceId, ws.workspaceId));
    expect(activities).toHaveLength(unique);

    // Rejeu intégral : rien de créé, tout compté en doublon, contacts inchangés
    const replay = await runContactImport({
      fileName: "5000.csv",
      rows: mapped.valid,
      deps: {
        startImport: (input) => startContactImport(ws.ctx(), input),
        importBatch: (input) => importContactsBatch(ws.ctx(), input),
      },
    });
    expect(replay.report.created).toBe(0);
    expect(replay.report.duplicates).toBe(mapped.valid.length);

    expect(elapsedMs).toBeLessThan(10_000);
  }, 30_000);
});
