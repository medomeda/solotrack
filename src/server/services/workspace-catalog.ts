import { asc, count, eq } from "drizzle-orm";

import { contacts, pipelineStages, sources, tags } from "@/db/schema";
import { db } from "@/lib/db";
import type { SourceOption, StageOption, TagOption } from "@/server/services/contact-types";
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

/** Origines du workspace, par ordre alphabétique (filtre de la Liste). */
export async function listSourceOptions(ctx: WorkspaceContext): Promise<SourceOption[]> {
  return db
    .select({ id: sources.id, name: sources.name })
    .from(sources)
    .where(eq(sources.workspaceId, ctx.workspaceId))
    .orderBy(asc(sources.name), asc(sources.id));
}

/** Nombre total de contacts du workspace, sans filtre (résumé « 12 résultats sur 5 012 contacts »). */
export async function countWorkspaceContacts(ctx: WorkspaceContext): Promise<number> {
  const [row] = await db.select({ total: count() }).from(contacts).where(eq(contacts.workspaceId, ctx.workspaceId));
  return row?.total ?? 0;
}
