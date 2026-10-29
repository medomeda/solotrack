"use server";

import { z } from "zod";

import { ok, type Result } from "@/lib/result";
import { runAction } from "@/server/actions/run-action";
import {
  createSegmentSchema,
  renameSegmentSchema,
  type SegmentSummary,
  segmentIdSchema,
  updateSegmentFiltersSchema,
} from "@/server/schemas/segments";
import {
  createSegment,
  deleteSegment,
  listSegments,
  renameSegment,
  updateSegmentFilters,
} from "@/server/services/segments";

const REVALIDATED_PATHS = ["/segments", "/contacts"] as const;

/** Entrée : aucune. Lecture seule : tous les rôles. Sortie : Segments avec effectif calculé. */
export async function listSegmentsAction(input?: unknown): Promise<Result<SegmentSummary[]>> {
  return runAction(input ?? {}, z.object({}), "read", async (ctx) => ok(await listSegments(ctx)));
}

/** Entrée : `{ name: string (1-60), filters: filtres de la Liste (au moins un actif, sans tri ni page) }`. Rôle : admin. */
export async function createSegmentAction(input: unknown): Promise<Result<SegmentSummary>> {
  return runAction(input, createSegmentSchema, "configure", (ctx, data) => createSegment(ctx, data), REVALIDATED_PATHS);
}

/** Entrée : `{ id: uuid, name: string (1-60) }`. Rôle : admin. */
export async function renameSegmentAction(input: unknown): Promise<Result<SegmentSummary>> {
  return runAction(input, renameSegmentSchema, "configure", (ctx, data) => renameSegment(ctx, data), REVALIDATED_PATHS);
}

/** Entrée : `{ id: uuid, filters }` (remplace les filtres). Rôle : admin. */
export async function updateSegmentFiltersAction(input: unknown): Promise<Result<SegmentSummary>> {
  return runAction(
    input,
    updateSegmentFiltersSchema,
    "configure",
    (ctx, data) => updateSegmentFilters(ctx, data),
    REVALIDATED_PATHS,
  );
}

/** Entrée : `{ id: uuid }`. Les contacts ne sont pas supprimés. Rôle : admin. */
export async function deleteSegmentAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input, segmentIdSchema, "configure", (ctx, data) => deleteSegment(ctx, data.id), REVALIDATED_PATHS);
}
