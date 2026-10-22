import { asc, eq } from "drizzle-orm";

import { pipelineStages, tags } from "@/db/schema";
import { db } from "@/lib/db";
import type { StageOption, TagOption } from "@/server/services/contact-types";
import type { WorkspaceContext } from "@/server/services/workspace-context";

/** Étapes du workspace, dans l'ordre du parcours. */
export async function listStageOptions(ctx: WorkspaceContext): Promise<StageOption[]> {
  return db
    .select({
      id: pipelineStages.id,
      name: pipelineStages.name,
      color: pipelineStages.color,
      position: pipelineStages.position,
    })
    .from(pipelineStages)
    .where(eq(pipelineStages.workspaceId, ctx.workspaceId))
    .orderBy(asc(pipelineStages.position), asc(pipelineStages.id));
}

/** Étiquettes du workspace, par ordre alphabétique. */
export async function listTagOptions(ctx: WorkspaceContext): Promise<TagOption[]> {
  return db
    .select({ id: tags.id, name: tags.name, color: tags.color })
    .from(tags)
    .where(eq(tags.workspaceId, ctx.workspaceId))
    .orderBy(asc(tags.name), asc(tags.id));
}
