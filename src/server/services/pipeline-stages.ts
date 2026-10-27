import { and, asc, count, desc, eq } from "drizzle-orm";

import { contacts, pipelineStages } from "@/db/schema";
import { db } from "@/lib/db";
import { isForeignKeyViolation, isUniqueViolation } from "@/lib/db-errors";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import type { CreatePipelineStageData, UpdatePipelineStageData } from "@/server/schemas/pipeline-stages";
import type { StageOption, StageWithCount } from "@/server/services/contact-types";
import type { WorkspaceContext } from "@/server/services/workspace-context";

function logFailure(event: string, ctx: WorkspaceContext, error: unknown): void {
  log("error", event, {
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    errorName: error instanceof Error ? error.name : "unknown",
  });
}

/* -------------------------------------------------------------------------- */
/* Lectures                                                                   */
/* -------------------------------------------------------------------------- */

/** Étapes du workspace avec le nombre de contacts rattachés (écran de configuration). */
export async function listPipelineStages(ctx: WorkspaceContext): Promise<StageWithCount[]> {
  const rows = await db
    .select({
      id: pipelineStages.id,
      name: pipelineStages.name,
      color: pipelineStages.color,
      position: pipelineStages.position,
      contactCount: count(contacts.id),
    })
    .from(pipelineStages)
    .leftJoin(
      contacts,
      and(eq(contacts.workspaceId, pipelineStages.workspaceId), eq(contacts.pipelineStageId, pipelineStages.id)),
    )
    .where(eq(pipelineStages.workspaceId, ctx.workspaceId))
    .groupBy(pipelineStages.id, pipelineStages.name, pipelineStages.color, pipelineStages.position)
    .orderBy(asc(pipelineStages.position), asc(pipelineStages.id));
  return rows;
}

/* -------------------------------------------------------------------------- */
/* Écritures                                                                  */
/* -------------------------------------------------------------------------- */

export async function createPipelineStage(
  ctx: WorkspaceContext,
  data: CreatePipelineStageData,
): Promise<Result<StageOption>> {
  try {
    const [last] = await db
      .select({ position: pipelineStages.position })
      .from(pipelineStages)
      .where(eq(pipelineStages.workspaceId, ctx.workspaceId))
      .orderBy(desc(pipelineStages.position), desc(pipelineStages.id))
      .limit(1);

    const [row] = await db
      .insert(pipelineStages)
      .values({
        workspaceId: ctx.workspaceId,
        name: data.name,
        color: data.color,
        position: (last?.position ?? -1) + 1,
      })
      .returning({
        id: pipelineStages.id,
        name: pipelineStages.name,
        color: pipelineStages.color,
        position: pipelineStages.position,
      });
    if (!row) return fail("INTERNAL");

    log("info", "pipeline_stage.created", {
      workspaceId: ctx.workspaceId,
      stageId: row.id,
      userId: ctx.userId,
    });
    return ok(row);
  } catch (e) {
    if (isUniqueViolation(e)) return fail("NAME_TAKEN");
    logFailure("pipeline_stage.create_failed", ctx, e);
    return fail("INTERNAL");
  }
}

export async function updatePipelineStage(
  ctx: WorkspaceContext,
  data: UpdatePipelineStageData,
): Promise<Result<StageOption>> {
  try {
    const changes: Partial<typeof pipelineStages.$inferInsert> = {};
    if (data.name !== undefined) changes.name = data.name;
    if (data.color !== undefined) changes.color = data.color;

    const rows = await db
      .update(pipelineStages)
      .set(changes)
      .where(and(eq(pipelineStages.workspaceId, ctx.workspaceId), eq(pipelineStages.id, data.id)))
      .returning({
        id: pipelineStages.id,
        name: pipelineStages.name,
        color: pipelineStages.color,
        position: pipelineStages.position,
      });
    const [row] = rows;
    if (!row) return fail("NOT_FOUND");

    log("info", "pipeline_stage.updated", {
      workspaceId: ctx.workspaceId,
      stageId: row.id,
      userId: ctx.userId,
    });
    return ok(row);
  } catch (e) {
    if (isUniqueViolation(e)) return fail("NAME_TAKEN");
    logFailure("pipeline_stage.update_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/**
 * Réordonne toutes les étapes du workspace. La liste doit couvrir exactement les étapes existantes,
 * sinon `NOT_FOUND` (aucune information sur les autres workspaces).
 */
export async function reorderPipelineStages(
  ctx: WorkspaceContext,
  orderedIds: string[],
): Promise<Result<{ orderedIds: string[] }>> {
  try {
    return await db.transaction(async (tx) => {
      const rows = await tx
        .select({ id: pipelineStages.id })
        .from(pipelineStages)
        .where(eq(pipelineStages.workspaceId, ctx.workspaceId));
      const current = new Set(rows.map((row) => row.id));
      if (current.size !== orderedIds.length || orderedIds.length === 0 || !orderedIds.every((id) => current.has(id))) {
        return fail("NOT_FOUND");
      }

      for (const [position, id] of orderedIds.entries()) {
        await tx
          .update(pipelineStages)
          .set({ position })
          .where(and(eq(pipelineStages.workspaceId, ctx.workspaceId), eq(pipelineStages.id, id)));
      }
      return ok({ orderedIds });
    });
  } catch (e) {
    logFailure("pipeline_stage.reorder_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/**
 * Supprime une étape vide. Refus explicite si elle porte des contacts (`STAGE_NOT_EMPTY`)
 * ou si c'est la dernière (`LAST_STAGE`) ; la clé étrangère `restrict` reste le filet de sécurité.
 */
export async function deletePipelineStage(ctx: WorkspaceContext, id: string): Promise<Result<{ id: string }>> {
  try {
    return await db.transaction(async (tx) => {
      const [stage] = await tx
        .select({ id: pipelineStages.id })
        .from(pipelineStages)
        .where(and(eq(pipelineStages.workspaceId, ctx.workspaceId), eq(pipelineStages.id, id)))
        .limit(1);
      if (!stage) return fail("NOT_FOUND");

      const [remaining] = await tx
        .select({ total: count() })
        .from(pipelineStages)
        .where(eq(pipelineStages.workspaceId, ctx.workspaceId));
      if ((remaining?.total ?? 0) <= 1) return fail("LAST_STAGE");

      const [used] = await tx
        .select({ total: count() })
        .from(contacts)
        .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.pipelineStageId, id)));
      if ((used?.total ?? 0) > 0) return fail("STAGE_NOT_EMPTY");

      await tx
        .delete(pipelineStages)
        .where(and(eq(pipelineStages.workspaceId, ctx.workspaceId), eq(pipelineStages.id, id)));
      log("info", "pipeline_stage.deleted", {
        workspaceId: ctx.workspaceId,
        stageId: id,
        userId: ctx.userId,
      });
      return ok({ id });
    });
  } catch (e) {
    // Course : un contact a été rattaché entre le comptage et la suppression
    if (isForeignKeyViolation(e)) return fail("STAGE_NOT_EMPTY");
    logFailure("pipeline_stage.delete_failed", ctx, e);
    return fail("INTERNAL");
  }
}
