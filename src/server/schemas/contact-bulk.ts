import { z } from "zod";

import { contactFiltersSchema } from "@/server/schemas/contact-filters";

/** Nombre maximal d'identifiants d'une sélection explicite. */
export const BULK_MAX_IDS = 200;
/** Plafond de contacts touchés par une action groupée portant sur un filtre. */
export const BULK_MAX_CONTACTS = 10_000;

const uuidSchema = z.uuid("Identifiant invalide");

/**
 * Portée d'une action groupée : la sélection (1 à 200 identifiants) ou tous les contacts d'un filtre,
 * avec le nombre affiché à l'utilisateur (`expectedCount`) pour détecter un ensemble qui a changé.
 * Le filtre peut contenir tri et page (ignorés).
 */
export const bulkScopeSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("ids"),
    ids: z
      .array(uuidSchema)
      .min(1, "Sélection vide")
      .max(BULK_MAX_IDS, "Sélection trop grande")
      .transform((ids) => [...new Set(ids)]),
  }),
  z.object({
    kind: z.literal("filter"),
    query: contactFiltersSchema,
    expectedCount: z.number().int().min(1),
  }),
]);
export type BulkScope = z.output<typeof bulkScopeSchema>;
export type BulkScopeInput = z.input<typeof bulkScopeSchema>;

export const bulkAddTagSchema = z.object({ tagId: uuidSchema, scope: bulkScopeSchema });
export type BulkAddTagData = z.output<typeof bulkAddTagSchema>;
export type BulkAddTagInput = z.input<typeof bulkAddTagSchema>;

export const bulkChangeStageSchema = z.object({ stageId: uuidSchema, scope: bulkScopeSchema });
export type BulkChangeStageData = z.output<typeof bulkChangeStageSchema>;
export type BulkChangeStageInput = z.input<typeof bulkChangeStageSchema>;
