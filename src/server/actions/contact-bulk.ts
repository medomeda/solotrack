"use server";

import type { Result } from "@/lib/result";
import { runAction } from "@/server/actions/run-action";
import { scheduleDispatch } from "@/server/email/schedule-dispatch";
import { bulkAddTagSchema, bulkChangeStageSchema } from "@/server/schemas/contact-bulk";
import { bulkAddTag, bulkChangeStage } from "@/server/services/contact-bulk";
import type { BulkResult } from "@/server/services/contact-types";

const REVALIDATED_PATHS = ["/contacts", "/parcours"] as const;

/**
 * Entrée : `{ tagId: uuid, scope }` avec `scope = { kind: "ids", ids: uuid[1..200] }`
 * ou `{ kind: "filter", query: filtres (tri et page ignorés), expectedCount: entier >= 1 }`.
 * Sortie : `{ affected, skipped }`. Rôle : editor ou admin.
 */
export async function bulkAddTagAction(input: unknown): Promise<Result<BulkResult>> {
  return runAction(
    input,
    bulkAddTagSchema,
    "write",
    async (ctx, data) => {
      const result = await bulkAddTag(ctx, data);
      // Inscriptions aux Séquences : premier e-mail immédiat via la file (le plafond étale le reste)
      if (result.success && (result.data.enrolled ?? 0) > 0) scheduleDispatch(ctx.workspaceId);
      return result;
    },
    REVALIDATED_PATHS,
  );
}

/** Entrée : `{ stageId: uuid, scope }` (même portée que `bulkAddTagAction`). Sortie : `{ affected, skipped }`. Rôle : editor ou admin. */
export async function bulkChangeStageAction(input: unknown): Promise<Result<BulkResult>> {
  return runAction(input, bulkChangeStageSchema, "write", (ctx, data) => bulkChangeStage(ctx, data), REVALIDATED_PATHS);
}
