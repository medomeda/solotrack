"use server";

import { z } from "zod";

import { ok, type Result } from "@/lib/result";
import { runAction } from "@/server/actions/run-action";
import { createTagSchema, tagIdSchema, updateTagSchema } from "@/server/schemas/tags";
import type { TagOption, TagWithCount } from "@/server/services/contact-types";
import { createTag, deleteTag, getTagSequenceImpact, listTagsWithCount, updateTag } from "@/server/services/tags";

const REVALIDATED_PATHS = ["/parametres/etiquettes", "/contacts", "/parcours"] as const;

/** Entrée : aucune (`{}` ou `undefined`). Lecture seule : viewer autorisé. Sert aussi à annoncer le nombre de contacts avant suppression. */
export async function listTagsWithCountAction(input?: unknown): Promise<Result<TagWithCount[]>> {
  return runAction(input ?? {}, z.object({}), "read", async (ctx) => ok(await listTagsWithCount(ctx)));
}

/** Entrée : `{ name: string (1-50), color?: "#RRGGBB" }` (couleur absente = teinte de la palette). Rôle : admin. */
export async function createTagAction(input: unknown): Promise<Result<TagOption>> {
  return runAction(input, createTagSchema, "configure", (ctx, data) => createTag(ctx, data), REVALIDATED_PATHS);
}

/**
 * Création seule d'une Étiquette depuis le constructeur de quiz (étape Résultats), décision de l'utilisateur du
 * 28/11/2026 (spec Phase 2 §10 point 1) : droit `write` (éditeur et admin). Renommer et supprimer restent réservés
 * à l'admin. Entrée et sortie identiques à `createTagAction`.
 */
export async function createTagFromQuizAction(input: unknown): Promise<Result<TagOption>> {
  return runAction(input, createTagSchema, "write", (ctx, data) => createTag(ctx, data), REVALIDATED_PATHS);
}

/** Entrée : `{ id: uuid, name?: string, color?: "#RRGGBB" }` (au moins un des deux). Rôle : admin. */
export async function updateTagAction(input: unknown): Promise<Result<TagOption>> {
  return runAction(input, updateTagSchema, "configure", (ctx, data) => updateTag(ctx, data), REVALIDATED_PATHS);
}

/** Entrée : `{ id: uuid }`. Sortie : `{ pausedSequences }` (Séquences mises en pause si on supprime). Rôle : admin. */
export async function getTagSequenceImpactAction(input: unknown): Promise<Result<{ pausedSequences: number }>> {
  return runAction(input, tagIdSchema, "configure", (ctx, data) => getTagSequenceImpact(ctx, data.id));
}

/** Entrée : `{ id: uuid }`. Sortie : `{ id, removedLinks, pausedSequences? }` (présent si > 0). Rôle : admin. */
export async function deleteTagAction(
  input: unknown,
): Promise<Result<{ id: string; removedLinks: number; pausedSequences?: number }>> {
  return runAction(input, tagIdSchema, "configure", (ctx, data) => deleteTag(ctx, data.id), REVALIDATED_PATHS);
}
