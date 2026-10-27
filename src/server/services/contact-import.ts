import { and, asc, eq } from "drizzle-orm";

import { contacts, interactions, pipelineStages, sources } from "@/db/schema";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import {
  IMPORT_BATCH_MAX_ROWS,
  type ImportBatchReport,
  type ImportContactsBatchInput,
  type ImportRowData,
  type ImportRowError,
  importRowSchema,
  type StartContactImportInput,
  type StartedImport,
} from "@/server/schemas/contact-import";
import type { WorkspaceContext } from "@/server/services/workspace-context";

const SOURCE_NAME_MAX_ATTEMPTS = 20;
const IMPORT_TIME_ZONE = "Europe/Paris";

/** Journal d'une erreur inattendue : nom de l'erreur uniquement, aucune donnée personnelle. */
function logFailure(event: string, ctx: WorkspaceContext, error: unknown): void {
  log("error", event, {
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    errorName: error instanceof Error ? error.name : "unknown",
  });
}

/** « Import manuel du 22/10/2026 14:32 » (heure de Paris). */
export function formatImportSourceName(date: Date): string {
  const parts = new Intl.DateTimeFormat("fr-FR", {
    timeZone: IMPORT_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "";
  return `Import manuel du ${part("day")}/${part("month")}/${part("year")} ${part("hour")}:${part("minute")}`;
}

/**
 * Crée l'Origine « Import manuel » du lot d'import. Le nom est unique dans le workspace
 * (contrainte `sources_workspace_name_uq`) : en cas de collision (deux imports dans la même minute),
 * un suffixe « (2) », « (3) »… est ajouté.
 * `NO_STAGE` si le workspace n'a aucune étape (les contacts importés ne pourraient pas être rangés).
 * Le nom du fichier est validé mais pas conservé : le schéma n'a pas de colonne pour lui.
 */
export async function startContactImport(
  ctx: WorkspaceContext,
  _input: StartContactImportInput,
): Promise<Result<StartedImport>> {
  try {
    const [stage] = await db
      .select({ id: pipelineStages.id })
      .from(pipelineStages)
      .where(eq(pipelineStages.workspaceId, ctx.workspaceId))
      .limit(1);
    if (!stage) return fail("NO_STAGE");

    const baseName = formatImportSourceName(new Date());
    for (let attempt = 1; attempt <= SOURCE_NAME_MAX_ATTEMPTS; attempt++) {
      const name = attempt === 1 ? baseName : `${baseName} (${attempt})`;
      const [created] = await db
        .insert(sources)
        .values({ workspaceId: ctx.workspaceId, name, type: "manual_import" })
        .onConflictDoNothing({ target: [sources.workspaceId, sources.name] })
        .returning({ id: sources.id, name: sources.name });
      if (created) {
        log("info", "contact.import_started", { workspaceId: ctx.workspaceId, userId: ctx.userId });
        return ok({ sourceId: created.id, sourceName: created.name });
      }
    }
    return fail("INTERNAL");
  } catch (e) {
    logFailure("contact.import_start_failed", ctx, e);
    return fail("INTERNAL");
  }
}

type RawRow = ImportContactsBatchInput["rows"][number];

/** Validation ligne par ligne : les lignes invalides sont rapportées, jamais bloquantes. */
function validateRows(rows: readonly RawRow[]): { valid: ImportRowData[]; errors: ImportRowError[] } {
  const valid: ImportRowData[] = [];
  const errors: ImportRowError[] = [];
  for (const row of rows) {
    const parsed = importRowSchema.safeParse(row);
    if (parsed.success) {
      valid.push(parsed.data);
    } else {
      errors.push({ line: row.line, reason: parsed.error.issues[0]?.message ?? "Ligne invalide" });
    }
  }
  return { valid, errors };
}

/**
 * Importe un lot (≤ 500 lignes) dans UNE transaction : contacts insérés avec `onConflictDoNothing`
 * sur (workspaceId, email), puis Activité `contact_created` pour les seules lignes réellement insérées.
 * Doublons = lignes valides − lignes insérées (base existante ET doublons internes au lot).
 * Rejouable sans risque : un contact existant n'est jamais modifié.
 */
export async function importContactsBatch(
  ctx: WorkspaceContext,
  input: ImportContactsBatchInput,
): Promise<Result<ImportBatchReport>> {
  if (input.rows.length > IMPORT_BATCH_MAX_ROWS) return fail("VALIDATION");
  try {
    // La source doit appartenir au workspace ET être une Origine d'import manuel (même réponse sinon : rien n'est révélé)
    const [source] = await db
      .select({ id: sources.id })
      .from(sources)
      .where(
        and(
          eq(sources.workspaceId, ctx.workspaceId),
          eq(sources.id, input.sourceId),
          eq(sources.type, "manual_import"),
        ),
      )
      .limit(1);
    if (!source) return fail("NOT_FOUND");

    const [firstStage] = await db
      .select({ id: pipelineStages.id })
      .from(pipelineStages)
      .where(eq(pipelineStages.workspaceId, ctx.workspaceId))
      .orderBy(asc(pipelineStages.position), asc(pipelineStages.id))
      .limit(1);
    if (!firstStage) return fail("NO_STAGE");

    const { valid, errors } = validateRows(input.rows);

    // Dédoublonnage dans le lot : la première occurrence est conservée
    const unique = new Map<string, ImportRowData>();
    for (const row of valid) if (!unique.has(row.email)) unique.set(row.email, row);

    let created = 0;
    if (unique.size > 0) {
      created = await db.transaction(async (tx) => {
        const inserted = await tx
          .insert(contacts)
          .values(
            [...unique.values()].map((row) => ({
              workspaceId: ctx.workspaceId,
              email: row.email,
              firstName: row.firstName,
              lastName: row.lastName,
              phone: row.phone,
              type: "prospect",
              sourceId: source.id,
              pipelineStageId: firstStage.id,
              consentAt: null,
              consentSource: null,
            })),
          )
          .onConflictDoNothing({ target: [contacts.workspaceId, contacts.email] })
          .returning({ id: contacts.id });

        if (inserted.length > 0) {
          await tx.insert(interactions).values(
            inserted.map((contact) => ({
              workspaceId: ctx.workspaceId,
              contactId: contact.id,
              type: "contact_created",
              metadata: { origin: "import" },
              createdBy: ctx.userId,
            })),
          );
        }
        return inserted.length;
      });
    }

    const report: ImportBatchReport = { created, duplicates: valid.length - created, errors };
    log("info", "contact.import_batch", {
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      rows: input.rows.length,
      created: report.created,
      duplicates: report.duplicates,
      errors: report.errors.length,
    });
    return ok(report);
  } catch (e) {
    logFailure("contact.import_batch_failed", ctx, e);
    return fail("INTERNAL");
  }
}
