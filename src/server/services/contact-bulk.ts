import { and, count, eq, inArray, type SQL, sql } from "drizzle-orm";

import { contacts, pipelineStages, tags } from "@/db/schema";
import { db } from "@/lib/db";
import { isSerializationFailure } from "@/lib/db-errors";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import { BULK_MAX_CONTACTS, type BulkScope } from "@/server/schemas/contact-bulk";
import { buildContactFilterCondition } from "@/server/services/contact-filters";
import type { BulkResult } from "@/server/services/contact-types";
import { enrollOnTagLinkedInTx } from "@/server/services/sequence-enrollment";
import type { WorkspaceContext } from "@/server/services/workspace-context";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export type ResolvedScope = { where: SQL; matched: number };

const RELOAD_MESSAGE = "La liste a changé depuis son affichage : rechargez la page puis recommencez.";

function logFailure(event: string, ctx: WorkspaceContext, error: unknown): void {
  log("error", event, {
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    errorName: error instanceof Error ? error.name : "unknown",
  });
}

/**
 * Transforme la portée en clause WHERE (toujours bornée au workspace) et compte les contacts concernés.
 * Les identifiants et filtres reçus ne prouvent rien : un identifiant étranger ne correspond à rien.
 * - `ids` : les identifiants hors workspace sont ignorés ; aucun contact trouvé -> NOT_FOUND.
 * - `filter` : le nombre recompté doit égaler `expectedCount`, et ne pas dépasser `BULK_MAX_CONTACTS`.
 */
export async function resolveScope(tx: Tx, ctx: WorkspaceContext, scope: BulkScope): Promise<Result<ResolvedScope>> {
  if (scope.kind === "ids") {
    const where = and(eq(contacts.workspaceId, ctx.workspaceId), inArray(contacts.id, scope.ids));
    if (!where) return fail("INTERNAL");
    const [row] = await tx.select({ total: count() }).from(contacts).where(where);
    const matched = row?.total ?? 0;
    return matched === 0 ? fail("NOT_FOUND") : ok({ where, matched });
  }

  const where = buildContactFilterCondition(ctx, scope.query);
  const [row] = await tx.select({ total: count() }).from(contacts).where(where);
  const matched = row?.total ?? 0;
  if (matched > BULK_MAX_CONTACTS) {
    return fail(
      "VALIDATION",
      { currentCount: matched },
      `Trop de contacts concernés (maximum ${BULK_MAX_CONTACTS.toLocaleString("fr-FR")} par action) : affinez le filtre.`,
    );
  }
  if (matched !== scope.expectedCount) return fail("VALIDATION", { currentCount: matched }, RELOAD_MESSAGE);
  return ok({ where, matched });
}

/**
 * Ajoute une étiquette à tous les contacts de la portée, en une instruction (INSERT ... SELECT ... ON CONFLICT
 * DO NOTHING RETURNING) dans une transaction `repeatable read` : le recomptage et l'écriture voient le même état.
 * Une Activité `tag_added` (metadata { tagId, tagName }) par contact RÉELLEMENT lié, dans la même instruction :
 * un contact qui avait déjà l'étiquette n'en reçoit aucune.
 */
export async function bulkAddTag(
  ctx: WorkspaceContext,
  data: { tagId: string; scope: BulkScope },
): Promise<Result<BulkResult>> {
  try {
    return await db.transaction(
      async (tx) => {
        const [tag] = await tx
          .select({ id: tags.id, name: tags.name })
          .from(tags)
          .where(and(eq(tags.workspaceId, ctx.workspaceId), eq(tags.id, data.tagId)))
          .limit(1);
        if (!tag) return fail("NOT_FOUND");

        const scope = await resolveScope(tx, ctx, data.scope);
        if (!scope.success) return scope;

        const inserted = await tx.execute<{ contact_id: string }>(sql`
          with linked as (
            insert into contact_tags (workspace_id, contact_id, tag_id)
            select ${contacts.workspaceId}, ${contacts.id}, ${tag.id}::uuid
            from ${contacts}
            where ${scope.data.where}
            on conflict do nothing
            returning contact_id
          )
          insert into interactions (workspace_id, contact_id, type, metadata, created_by)
          select
            ${ctx.workspaceId}::uuid,
            linked.contact_id,
            'tag_added',
            jsonb_build_object('tagId', ${tag.id}::uuid, 'tagName', ${tag.name}::text),
            ${ctx.userId}::uuid
          from linked
          returning contact_id
        `);
        const affected = inserted.rows.length;
        // Séquences déclenchées par cette Étiquette : seuls les contacts NOUVELLEMENT liés (ADR 009 §2), même transaction
        const { enrolled } = await enrollOnTagLinkedInTx(
          tx,
          ctx.workspaceId,
          tag.id,
          inserted.rows.map((row) => row.contact_id),
        );
        log("info", "contact.bulk_tag_added", {
          workspaceId: ctx.workspaceId,
          userId: ctx.userId,
          tagId: tag.id,
          affected,
          enrolled,
        });
        // `enrolled` présent seulement s'il y a des inscriptions (contrat existant inchangé sinon)
        return ok({ affected, skipped: scope.data.matched - affected, ...(enrolled > 0 ? { enrolled } : {}) });
      },
      { isolationLevel: "repeatable read" },
    );
  } catch (e) {
    if (isSerializationFailure(e)) return fail("VALIDATION", undefined, RELOAD_MESSAGE);
    logFailure("contact.bulk_tag_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/**
 * Change l'étape de tous les contacts de la portée dont l'étape diffère, en une instruction : verrouillage des
 * lignes concernées, UPDATE ... RETURNING de l'étape précédente, puis une Activité `stage_changed` par contact
 * réellement modifié (même `metadata` que `changeContactStage`). Les contacts déjà à l'étape cible sont comptés
 * dans `skipped`, sans Activité.
 */
export async function bulkChangeStage(
  ctx: WorkspaceContext,
  data: { stageId: string; scope: BulkScope },
): Promise<Result<BulkResult>> {
  try {
    return await db.transaction(
      async (tx) => {
        const [stage] = await tx
          .select({ id: pipelineStages.id, name: pipelineStages.name })
          .from(pipelineStages)
          .where(and(eq(pipelineStages.workspaceId, ctx.workspaceId), eq(pipelineStages.id, data.stageId)))
          .limit(1);
        if (!stage) return fail("NOT_FOUND");

        const scope = await resolveScope(tx, ctx, data.scope);
        if (!scope.success) return scope;

        const changed = await tx.execute(sql`
          with target as (
            select ${contacts.id} as contact_id, ${contacts.pipelineStageId} as from_stage_id
            from ${contacts}
            where ${scope.data.where}
              and ${contacts.pipelineStageId} is distinct from ${stage.id}::uuid
            for update
          ), updated as (
            update ${contacts}
            set pipeline_stage_id = ${stage.id}::uuid, updated_at = now()
            from target
            where ${contacts.workspaceId} = ${ctx.workspaceId}::uuid and ${contacts.id} = target.contact_id
            returning ${contacts.id} as contact_id, target.from_stage_id as from_stage_id
          )
          insert into interactions (workspace_id, contact_id, type, metadata, created_by)
          select
            ${ctx.workspaceId}::uuid,
            updated.contact_id,
            'stage_changed',
            jsonb_build_object(
              'fromStageId', updated.from_stage_id,
              'toStageId', ${stage.id}::uuid,
              'fromStageName', previous.name,
              'toStageName', ${stage.name}::text
            ),
            ${ctx.userId}::uuid
          from updated
          left join pipeline_stages previous
            on previous.workspace_id = ${ctx.workspaceId}::uuid and previous.id = updated.from_stage_id
          returning contact_id
        `);
        const affected = changed.rows.length;
        log("info", "contact.bulk_stage_changed", {
          workspaceId: ctx.workspaceId,
          userId: ctx.userId,
          stageId: stage.id,
          affected,
        });
        return ok({ affected, skipped: scope.data.matched - affected });
      },
      { isolationLevel: "repeatable read" },
    );
  } catch (e) {
    if (isSerializationFailure(e)) return fail("VALIDATION", undefined, RELOAD_MESSAGE);
    logFailure("contact.bulk_stage_failed", ctx, e);
    return fail("INTERNAL");
  }
}
