import { z } from "zod";

import { HEX_COLOR_REGEX } from "@/db/constants";

const MAX_STAGE_NAME_LENGTH = 60;
export const DEFAULT_STAGE_COLOR = "#888888";

const uuidSchema = z.uuid("Identifiant invalide");

/** Nom d'étape rogné, jamais vide (le nom est unique par workspace, contrainte en base). */
export const stageNameSchema = z
  .string("Le nom de l'étape est obligatoire")
  .trim()
  .min(1, "Le nom de l'étape est obligatoire")
  .max(MAX_STAGE_NAME_LENGTH, "Nom d'étape trop long");

/** Couleur hexadécimale #RRGGBB, normalisée en minuscules (même format que le CHECK de la base). */
export const stageColorSchema = z
  .string("Couleur invalide")
  .trim()
  .regex(new RegExp(HEX_COLOR_REGEX), "Couleur invalide")
  .transform((value) => value.toLowerCase());

export const createPipelineStageSchema = z.strictObject({
  name: stageNameSchema,
  color: stageColorSchema.default(DEFAULT_STAGE_COLOR),
});
export type CreatePipelineStageInput = z.input<typeof createPipelineStageSchema>;
export type CreatePipelineStageData = z.output<typeof createPipelineStageSchema>;

export const updatePipelineStageSchema = z
  .strictObject({
    id: uuidSchema,
    name: stageNameSchema.optional(),
    color: stageColorSchema.optional(),
  })
  .refine((data) => data.name !== undefined || data.color !== undefined, "Aucune modification");
export type UpdatePipelineStageInput = z.input<typeof updatePipelineStageSchema>;
export type UpdatePipelineStageData = z.output<typeof updatePipelineStageSchema>;

/** Réordonnancement : la liste doit contenir chaque étape du workspace exactement une fois (vérifié au service). */
export const reorderPipelineStagesSchema = z.strictObject({
  orderedIds: z
    .array(uuidSchema)
    .min(1, "Aucune étape à réordonner")
    .refine((ids) => new Set(ids).size === ids.length, "Identifiants en double"),
});
export type ReorderPipelineStagesInput = z.input<typeof reorderPipelineStagesSchema>;
export type ReorderPipelineStagesData = z.output<typeof reorderPipelineStagesSchema>;

export const pipelineStageIdSchema = z.object({ id: uuidSchema });
export type PipelineStageIdInput = z.input<typeof pipelineStageIdSchema>;

/** Nombre maximal de cartes rendues par colonne du Parcours commercial (décision du 27/10/2026). */
export const KANBAN_COLUMN_LIMIT = 100;
