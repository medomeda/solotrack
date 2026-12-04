import { and, asc, count, eq, ne } from "drizzle-orm";

import { contactTags, tags } from "@/db/schema";
import { db } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db-errors";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import { TAG_PALETTE } from "@/lib/tag-palette";
import type { CreateTagData, UpdateTagData } from "@/server/schemas/tags";
import type { TagOption, TagWithCount } from "@/server/services/contact-types";
import { countSequencesUsingTrigger, pauseSequencesForDeletedTriggerInTx } from "@/server/services/sequence-enrollment";
import type { WorkspaceContext } from "@/server/services/workspace-context";

function logFailure(event: string, ctx: WorkspaceContext, error: unknown): void {
  log("error", event, {
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    errorName: error instanceof Error ? error.name : "unknown",
  });
}

/** Clé de comparaison des noms : insensible à la casse (la contrainte de la base y est sensible). */
function nameKey(name: string): string {
  return name.trim().toLocaleLowerCase("fr");
}

/**
 * Un autre nom d'étiquette du workspace est-il identique, à la casse près ? Comparaison en JavaScript
 * (le nombre d'étiquettes d'un workspace est faible) : indépendante de la locale de la base.
 */
async function isNameTaken(ctx: WorkspaceContext, name: string, excludeId?: string): Promise<boolean> {
  const rows = await db
    .select({ name: tags.name })
    .from(tags)
    .where(and(eq(tags.workspaceId, ctx.workspaceId), excludeId ? ne(tags.id, excludeId) : undefined));
  const wanted = nameKey(name);
  return rows.some((row) => nameKey(row.name) === wanted);
}

/* -------------------------------------------------------------------------- */
/* Lectures                                                                   */
/* -------------------------------------------------------------------------- */

/** Étiquettes du workspace (ordre alphabétique) avec le nombre de contacts qui les portent. */
export async function listTagsWithCount(ctx: WorkspaceContext): Promise<TagWithCount[]> {
  return db
    .select({
      id: tags.id,
      name: tags.name,
      color: tags.color,
      contactCount: count(contactTags.contactId),
    })
    .from(tags)
    .leftJoin(contactTags, and(eq(contactTags.workspaceId, tags.workspaceId), eq(contactTags.tagId, tags.id)))
    .where(eq(tags.workspaceId, ctx.workspaceId))
    .groupBy(tags.id, tags.name, tags.color)
    .orderBy(asc(tags.name), asc(tags.id));
}

/* -------------------------------------------------------------------------- */
/* Écritures                                                                  */
/* -------------------------------------------------------------------------- */

export async function createTag(ctx: WorkspaceContext, data: CreateTagData): Promise<Result<TagOption>> {
  try {
    if (await isNameTaken(ctx, data.name)) return fail("NAME_TAKEN");

    let color = data.color;
    if (!color) {
      // Teinte suivante de la palette, selon le nombre d'étiquettes existantes
      const [existing] = await db.select({ total: count() }).from(tags).where(eq(tags.workspaceId, ctx.workspaceId));
      color = TAG_PALETTE[(existing?.total ?? 0) % TAG_PALETTE.length].hex;
    }

    const [row] = await db
      .insert(tags)
      .values({ workspaceId: ctx.workspaceId, name: data.name, color })
      .returning({ id: tags.id, name: tags.name, color: tags.color });
    if (!row) return fail("INTERNAL");

    log("info", "tag.created", { workspaceId: ctx.workspaceId, tagId: row.id, userId: ctx.userId });
    return ok(row);
  } catch (e) {
    if (isUniqueViolation(e)) return fail("NAME_TAKEN");
    logFailure("tag.create_failed", ctx, e);
    return fail("INTERNAL");
  }
}

export async function updateTag(ctx: WorkspaceContext, data: UpdateTagData): Promise<Result<TagOption>> {
  try {
    const [current] = await db
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.workspaceId, ctx.workspaceId), eq(tags.id, data.id)))
      .limit(1);
    if (!current) return fail("NOT_FOUND");

    if (data.name !== undefined && (await isNameTaken(ctx, data.name, data.id))) return fail("NAME_TAKEN");

    const changes: Partial<typeof tags.$inferInsert> = {};
    if (data.name !== undefined) changes.name = data.name;
    if (data.color !== undefined) changes.color = data.color;

    const [row] = await db
      .update(tags)
      .set(changes)
      .where(and(eq(tags.workspaceId, ctx.workspaceId), eq(tags.id, data.id)))
      .returning({ id: tags.id, name: tags.name, color: tags.color });
    if (!row) return fail("NOT_FOUND");

    log("info", "tag.updated", { workspaceId: ctx.workspaceId, tagId: row.id, userId: ctx.userId });
    return ok(row);
  } catch (e) {
    if (isUniqueViolation(e)) return fail("NAME_TAKEN");
    logFailure("tag.update_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/**
 * Supprime une étiquette : seules les liaisons sont retirées (cascade de la clé étrangère), les contacts
 * restent. Aucune Activité n'est créée (l'étiquette n'existe plus ; voir le compte rendu de l'épic 1.4).
 * Renvoie le nombre de liaisons retirées.
 */
export async function deleteTag(
  ctx: WorkspaceContext,
  id: string,
): Promise<Result<{ id: string; removedLinks: number; pausedSequences?: number }>> {
  try {
    return await db.transaction(async (tx) => {
      const [tag] = await tx
        .select({ id: tags.id })
        .from(tags)
        .where(and(eq(tags.workspaceId, ctx.workspaceId), eq(tags.id, id)))
        .limit(1)
        .for("update");
      if (!tag) return fail("NOT_FOUND");

      const [links] = await tx
        .select({ total: count() })
        .from(contactTags)
        .where(and(eq(contactTags.workspaceId, ctx.workspaceId), eq(contactTags.tagId, id)));
      const removedLinks = links?.total ?? 0;

      // Séquences déclenchées par cette Étiquette : en pause `trigger_deleted`, même transaction (ADR 009 §6)
      const pausedSequences = await pauseSequencesForDeletedTriggerInTx(tx, ctx.workspaceId, { tagId: id });
      await tx.delete(tags).where(and(eq(tags.workspaceId, ctx.workspaceId), eq(tags.id, id)));
      log("info", "tag.deleted", {
        workspaceId: ctx.workspaceId,
        tagId: id,
        userId: ctx.userId,
        removedLinks,
        pausedSequences,
      });
      // `pausedSequences` présent seulement si des Séquences ont été mises en pause (contrat existant inchangé sinon)
      return ok({ id, removedLinks, ...(pausedSequences > 0 ? { pausedSequences } : {}) });
    });
  } catch (e) {
    logFailure("tag.delete_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/** Impact annoncé dans le dialogue de suppression : Séquences (actives ou en pause) qui seront mises en pause. */
export async function getTagSequenceImpact(
  ctx: WorkspaceContext,
  id: string,
): Promise<Result<{ pausedSequences: number }>> {
  try {
    const [tag] = await db
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.workspaceId, ctx.workspaceId), eq(tags.id, id)))
      .limit(1);
    if (!tag) return fail("NOT_FOUND");
    return ok({ pausedSequences: await countSequencesUsingTrigger(ctx.workspaceId, { tagId: id }) });
  } catch (e) {
    logFailure("tag.impact_failed", ctx, e);
    return fail("INTERNAL");
  }
}
