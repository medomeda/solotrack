import { revalidatePath } from "next/cache";

import type { z } from "zod";

import { fail, type Result } from "@/lib/result";
import { can, type WorkspaceAction } from "@/server/services/permissions";
import { getWorkspaceContext, type WorkspaceContext } from "@/server/services/workspace-context";

/**
 * Ordre de security.md §1 : contexte workspace -> validation Zod -> rôle -> service -> revalidation.
 * Le workspace vient uniquement de la session, jamais de l'entrée.
 * `revalidate` : chemins à invalider après un succès (vide pour une lecture).
 */
export async function runAction<S extends z.ZodType, T>(
  input: unknown,
  schema: S,
  action: WorkspaceAction,
  run: (ctx: WorkspaceContext, data: z.output<S>) => Promise<Result<T>>,
  revalidate: readonly string[] = [],
): Promise<Result<T>> {
  const ctx = await getWorkspaceContext();
  if (!ctx) return fail("UNAUTHORIZED");

  const parsed = schema.safeParse(input);
  if (!parsed.success) return fail("VALIDATION");

  if (!can(ctx.role, action)) return fail("FORBIDDEN");

  const result = await run(ctx, parsed.data);
  if (result.success) {
    for (const path of revalidate) revalidatePath(path);
  }
  return result;
}
