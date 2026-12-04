import { z } from "zod";

import {
  EMAIL_SEQUENCE_DELAY_DAYS_MAX,
  EMAIL_SEQUENCE_NAME_MAX_LENGTH,
  EMAIL_SEQUENCE_SEND_HOUR_MAX,
  EMAIL_SEQUENCE_SEND_HOUR_MIN,
} from "@/db/constants";
import { emailContentSchema, emailPreviewTextSchema, emailSubjectSchema } from "@/server/schemas/email-content";

// Séquences (ADR 009, spec Phase 3 §13.2) : AUCUNE règle de contenu propre, mêmes schémas que la Campagne.

const uuid = z.uuid("Identifiant invalide");

export const sequenceNameSchema = z
  .string("Le nom est obligatoire")
  .trim()
  .min(1, "Le nom est obligatoire")
  .max(EMAIL_SEQUENCE_NAME_MAX_LENGTH, `Nom trop long (${EMAIL_SEQUENCE_NAME_MAX_LENGTH} caractères au maximum)`)
  .refine((value) => !value.includes("\0"), "Caractère non autorisé");

const delayDaysSchema = z
  .number()
  .int("Nombre de jours entier")
  .min(0, "Délai invalide")
  .max(EMAIL_SEQUENCE_DELAY_DAYS_MAX, `${EMAIL_SEQUENCE_DELAY_DAYS_MAX} jours au maximum`);

export const sequenceIdSchema = z.object({ sequenceId: uuid });
export const stepRefSchema = z.object({ sequenceId: uuid, stepId: uuid });

export const createSequenceSchema = z.object({ name: sequenceNameSchema.default("Nouvelle séquence") });
export const renameSequenceSchema = z.object({ sequenceId: uuid, name: sequenceNameSchema });

export const sequenceTriggerSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("tag_added"), tagId: uuid }),
  z.object({ type: z.literal("quiz_completed"), quizId: uuid }),
]);
export type SequenceTriggerInput = z.output<typeof sequenceTriggerSchema>;

export const updateSequenceSettingsSchema = z.object({
  sequenceId: uuid,
  trigger: sequenceTriggerSchema.optional(),
  sendHour: z
    .number()
    .int()
    .min(
      EMAIL_SEQUENCE_SEND_HOUR_MIN,
      `Heure d'envoi entre ${EMAIL_SEQUENCE_SEND_HOUR_MIN} h et ${EMAIL_SEQUENCE_SEND_HOUR_MAX} h`,
    )
    .max(
      EMAIL_SEQUENCE_SEND_HOUR_MAX,
      `Heure d'envoi entre ${EMAIL_SEQUENCE_SEND_HOUR_MIN} h et ${EMAIL_SEQUENCE_SEND_HOUR_MAX} h`,
    )
    .optional(),
});
export type UpdateSequenceSettingsData = z.output<typeof updateSequenceSettingsSchema>;

/** `afterStepId` nul : nouvel e-mail en tête. */
export const addStepSchema = z.object({
  sequenceId: uuid,
  afterStepId: uuid.nullable(),
  delayDays: delayDaysSchema.default(2),
});
export type AddStepData = z.output<typeof addStepSchema>;

export const updateStepSchema = z.object({
  sequenceId: uuid,
  stepId: uuid,
  subject: emailSubjectSchema.optional(),
  previewText: emailPreviewTextSchema.nullable().optional(),
  content: emailContentSchema.optional(),
  delayDays: delayDaysSchema.optional(),
});
export type UpdateStepData = z.output<typeof updateStepSchema>;

export const moveStepSchema = stepRefSchema.extend({ direction: z.enum(["up", "down"]) });
export type MoveStepData = z.output<typeof moveStepSchema>;

/** Aperçu d'un e-mail ENREGISTRÉ : contact réel du workspace ou prénom d'exemple (`null`). */
export const previewStepSchema = stepRefSchema.extend({ contactId: uuid.nullable().default(null) });
export type PreviewStepData = z.output<typeof previewStepSchema>;

/** Sous-lot 3.1b (liste paginée des inscrits) : schéma prêt, sans action au 3.1a. */
export const listEnrollmentsSchema = sequenceIdSchema.extend({
  status: z.enum(["all", "active", "completed", "exited"]).default("all"),
  page: z.number().int().min(1).max(100_000).default(1),
});
