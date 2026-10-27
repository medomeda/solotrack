"use server";

import { revalidatePath } from "next/cache";

import type { z } from "zod";

import { fail, type Result } from "@/lib/result";
import {
  createPipelineStageSchema,
  pipelineStageIdSchema,
  reorderPipelineStagesSchema,
  updatePipelineStageSchema,
} from "@/server/schemas/pipeline-stages";
import type { StageOption } from "@/server/services/contact-types";
import { can, type WorkspaceAction } from "@/server/services/permissions";
import {
  createPipelineStage,
  deletePipelineStage,
  reorderPipelineStages,
  updatePipelineStage,
} from "@/server/services/pipeline-stages";
import { getWorkspaceContext, type WorkspaceContext } from "@/server/services/workspace-context";

/**
 * Ordre de security.md §1 : contexte workspace -> validation Zod -> rôle -> service -> revalidation.
 * Toute la configuration des étapes est réservée à l'admin (`configure`).
 */
async function runAction<S extends z.ZodType, T>(
  input: unknown,
  schema: S,
  run: (ctx: WorkspaceContext, data: z.output<S>) => Promise<Result<T>>,
): Promise<Result<T>> {
  const ctx = await getWorkspaceContext();
  if (!ctx) return fail("UNAUTHORIZED");

  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION");

  const action: WorkspaceAction = "configure";
  if (!can(ctx.role, action)) return fail("FORBIDDEN");

  const result = await run(ctx, parsed.data);
  if (result.success) {
    revalidatePath("/parametres/etapes");
    revalidatePath("/parcours");
    revalidatePath("/contacts");
  }
  return result;
}

export async function createPipelineStageAction(input: unknown): Promise<Result<StageOption>> {
  return runAction(input, createPipelineStageSchema, (ctx, data) => createPipelineStage(ctx, data));
}

export async function updatePipelineStageAction(input: unknown): Promise<Result<StageOption>> {
  return runAction(input, updatePipelineStageSchema, (ctx, data) => updatePipelineStage(ctx, data));
}

export async function reorderPipelineStagesAction(input: unknown): Promise<Result<{ orderedIds: string[] }>> {
  return runAction(input, reorderPipelineStagesSchema, (ctx, data) => reorderPipelineStages(ctx, data.orderedIds));
}

export async function deletePipelineStageAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input, pipelineStageIdSchema, (ctx, data) => deletePipelineStage(ctx, data.id));
}
