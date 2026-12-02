import { and, asc, count, eq, ne } from "drizzle-orm";

import { contacts, pipelineStages, segments, sources, tags } from "@/db/schema";
import { db } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db-errors";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import type { ContactFilters } from "@/server/schemas/contact-filters";
import {
  type CreateSegmentData,
  parseStoredSegmentFilters,
  type RenameSegmentData,
  type SegmentSummary,
  type UpdateSegmentFiltersData,
} from "@/server/schemas/segments";
import { buildContactFilterCondition } from "@/server/services/contact-filters";
import type { WorkspaceContext } from "@/server/services/workspace-context";

function logFailure(event: string, ctx: WorkspaceContext, error: unknown): void {
  log("error", event, {
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    errorName: error instanceof Error ? error.name : "unknown",
  });
}

/** Clé de comparaison des noms : insensible à la casse. */
function nameKey(name: string): string {
  return name.trim().toLocaleLowerCase("fr");
}

async function isNameTaken(ctx: WorkspaceContext, name: string, excludeId?: string): Promise<boolean> {
  const rows = await db
    .select({ name: segments.name })
    .from(segments)
    .where(and(eq(segments.workspaceId, ctx.workspaceId), excludeId ? ne(segments.id, excludeId) : undefined));
  const wanted = nameKey(name);
  return rows.some((row) => nameKey(row.name) === wanted);
}

export type Catalog = { stageIds: Set<string>; sourceIds: Set<string>; tagIds: Set<string> };

/** Identifiants existants du workspace : tout autre identifiant d'un Segment est caduc. */
export async function loadCatalog(ctx: WorkspaceContext): Promise<Catalog> {
  const [stageRows, sourceRows, tagRows] = await Promise.all([
    db.select({ id: pipelineStages.id }).from(pipelineStages).where(eq(pipelineStages.workspaceId, ctx.workspaceId)),
    db.select({ id: sources.id }).from(sources).where(eq(sources.workspaceId, ctx.workspaceId)),
    db.select({ id: tags.id }).from(tags).where(eq(tags.workspaceId, ctx.workspaceId)),
  ]);
  return {
    stageIds: new Set(stageRows.map((row) => row.id)),
    sourceIds: new Set(sourceRows.map((row) => row.id)),
    tagIds: new Set(tagRows.map((row) => row.id)),
  };
}

/** Retire les identifiants caducs (sans réécrire le Segment) et les compte. */
export function dropStaleIds(filters: ContactFilters, catalog: Catalog): { filters: ContactFilters; dropped: number } {
  const keep = (ids: string[], known: Set<string>) => ids.filter((id) => known.has(id));
  const stageIds = keep(filters.stageIds, catalog.stageIds);
  const sourceIds = keep(filters.sourceIds, catalog.sourceIds);
  const tagIds = keep(filters.tagIds, catalog.tagIds);
  const dropped =
    filters.stageIds.length -
    stageIds.length +
    (filters.sourceIds.length - sourceIds.length) +
    (filters.tagIds.length - tagIds.length);
  return { filters: { ...filters, stageIds, sourceIds, tagIds }, dropped };
}

type SegmentRow = { id: string; name: string; filters: unknown; createdAt: Date };

async function toSummary(
  ctx: WorkspaceContext,
  row: SegmentRow,
  catalog: Catalog,
  withCount: boolean,
): Promise<SegmentSummary> {
  const stored = parseStoredSegmentFilters(row.filters);
  const { filters, dropped } = dropStaleIds(stored.filters, catalog);
  let contactCount: number | null = null;
  if (withCount) {
    const [result] = await db
      .select({ total: count() })
      .from(contacts)
      .where(buildContactFilterCondition(ctx, filters));
    contactCount = result?.total ?? 0;
  }
  return {
    id: row.id,
    name: row.name,
    filters,
    ignoredCount: stored.invalidCount + dropped,
    contactCount,
    createdAt: row.createdAt.toISOString(),
  };
}

const SELECTION = { id: segments.id, name: segments.name, filters: segments.filters, createdAt: segments.createdAt };

/* -------------------------------------------------------------------------- */
/* Lectures                                                                   */
/* -------------------------------------------------------------------------- */

/** Segments du workspace (ordre alphabétique), avec l'effectif calculé à la volée si `withCount`. */
export async function listSegments(
  ctx: WorkspaceContext,
  options: { withCount?: boolean } = {},
): Promise<SegmentSummary[]> {
  const rows = await db
    .select(SELECTION)
    .from(segments)
    .where(eq(segments.workspaceId, ctx.workspaceId))
    .orderBy(asc(segments.name), asc(segments.id));
  if (rows.length === 0) return [];
  const catalog = await loadCatalog(ctx);
  return Promise.all(rows.map((row) => toSummary(ctx, row, catalog, options.withCount ?? true)));
}

export async function getSegment(ctx: WorkspaceContext, id: string): Promise<SegmentSummary | null> {
  const [row] = await db
    .select(SELECTION)
    .from(segments)
    .where(and(eq(segments.workspaceId, ctx.workspaceId), eq(segments.id, id)))
    .limit(1);
  if (!row) return null;
  return toSummary(ctx, row, await loadCatalog(ctx), true);
}

/* -------------------------------------------------------------------------- */
/* Écritures                                                                  */
/* -------------------------------------------------------------------------- */

export async function createSegment(ctx: WorkspaceContext, data: CreateSegmentData): Promise<Result<SegmentSummary>> {
  try {
    if (await isNameTaken(ctx, data.name)) return fail("NAME_TAKEN");
    const [row] = await db
      .insert(segments)
      .values({ workspaceId: ctx.workspaceId, name: data.name, filters: data.filters, createdBy: ctx.userId })
      .returning(SELECTION);
    if (!row) return fail("INTERNAL");
    log("info", "segment.created", { workspaceId: ctx.workspaceId, segmentId: row.id, userId: ctx.userId });
    return ok(await toSummary(ctx, row, await loadCatalog(ctx), true));
  } catch (e) {
    if (isUniqueViolation(e)) return fail("NAME_TAKEN");
    logFailure("segment.create_failed", ctx, e);
    return fail("INTERNAL");
  }
}

export async function renameSegment(ctx: WorkspaceContext, data: RenameSegmentData): Promise<Result<SegmentSummary>> {
  try {
    const [current] = await db
      .select({ id: segments.id })
      .from(segments)
      .where(and(eq(segments.workspaceId, ctx.workspaceId), eq(segments.id, data.id)))
      .limit(1);
    if (!current) return fail("NOT_FOUND");
    if (await isNameTaken(ctx, data.name, data.id)) return fail("NAME_TAKEN");

    const [row] = await db
      .update(segments)
      .set({ name: data.name })
      .where(and(eq(segments.workspaceId, ctx.workspaceId), eq(segments.id, data.id)))
      .returning(SELECTION);
    if (!row) return fail("NOT_FOUND");
    log("info", "segment.renamed", { workspaceId: ctx.workspaceId, segmentId: row.id, userId: ctx.userId });
    return ok(await toSummary(ctx, row, await loadCatalog(ctx), true));
  } catch (e) {
    if (isUniqueViolation(e)) return fail("NAME_TAKEN");
    logFailure("segment.rename_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/** Remplace les filtres du Segment (les identifiants caducs enregistrés sont ainsi nettoyés par l'administrateur). */
export async function updateSegmentFilters(
  ctx: WorkspaceContext,
  data: UpdateSegmentFiltersData,
): Promise<Result<SegmentSummary>> {
  try {
    const [row] = await db
      .update(segments)
      .set({ filters: data.filters })
      .where(and(eq(segments.workspaceId, ctx.workspaceId), eq(segments.id, data.id)))
      .returning(SELECTION);
    if (!row) return fail("NOT_FOUND");
    log("info", "segment.filters_updated", { workspaceId: ctx.workspaceId, segmentId: row.id, userId: ctx.userId });
    return ok(await toSummary(ctx, row, await loadCatalog(ctx), true));
  } catch (e) {
    logFailure("segment.update_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/** Supprime le Segment seul : les contacts ne sont pas touchés. */
export async function deleteSegment(ctx: WorkspaceContext, id: string): Promise<Result<{ id: string }>> {
  try {
    const rows = await db
      .delete(segments)
      .where(and(eq(segments.workspaceId, ctx.workspaceId), eq(segments.id, id)))
      .returning({ id: segments.id });
    if (rows.length === 0) return fail("NOT_FOUND");
    log("info", "segment.deleted", { workspaceId: ctx.workspaceId, segmentId: id, userId: ctx.userId });
    return ok({ id });
  } catch (e) {
    logFailure("segment.delete_failed", ctx, e);
    return fail("INTERNAL");
  }
}
