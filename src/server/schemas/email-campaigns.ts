import { z } from "zod";

import { EMAIL_CAMPAIGN_NAME_MAX_LENGTH, EMAIL_MESSAGE_STATUSES, EMAIL_TARGET_TAGS_MAX } from "@/db/constants";
import { bulkScopeSchema } from "@/server/schemas/contact-bulk";
import { emailContentSchema, emailPreviewTextSchema, emailSubjectSchema } from "@/server/schemas/email-content";

const uuid = z.uuid("Identifiant invalide");

export const EMAIL_PAGE_SIZE = 50;

export const campaignNameSchema = z
  .string("Le nom est obligatoire")
  .trim()
  .min(1, "Le nom est obligatoire")
  .max(EMAIL_CAMPAIGN_NAME_MAX_LENGTH, `Nom trop long (${EMAIL_CAMPAIGN_NAME_MAX_LENGTH} caractères au maximum)`)
  .refine((value) => !value.includes("\0"), "Caractère non autorisé");

/** Un seul mode de ciblage à la fois (PRD Phase 3 §5.1 bis). `selection` : la liste fixe se gère par ses propres actions. */
export const campaignTargetSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("segment"), segmentId: uuid }),
  z.object({
    mode: z.literal("tags"),
    tagIds: z
      .array(uuid)
      .min(1, "Choisissez au moins une Étiquette")
      .max(EMAIL_TARGET_TAGS_MAX)
      .transform((ids) => [...new Set(ids)]),
  }),
  z.object({ mode: z.literal("selection") }),
  z.object({ mode: z.literal("all") }),
]);
export type CampaignTargetInput = z.output<typeof campaignTargetSchema>;

export const campaignIdSchema = z.object({ campaignId: uuid });

export const createCampaignSchema = z.object({ name: campaignNameSchema.default("Nouvelle campagne") });

export const updateCampaignSchema = z.object({
  campaignId: uuid,
  name: campaignNameSchema.optional(),
  subject: emailSubjectSchema.optional(),
  previewText: emailPreviewTextSchema.nullable().optional(),
  content: emailContentSchema.optional(),
  target: campaignTargetSchema.nullable().optional(),
});
export type UpdateCampaignData = z.output<typeof updateCampaignSchema>;

export const previewRecipientsSchema = z.object({
  campaignId: uuid,
  page: z.number().int().min(1).max(100_000).default(1),
});

/** `expectedRecipientCount` : décompte VU par l'admin dans la confirmation ; refus s'il a changé depuis. */
export const launchCampaignSchema = z.object({
  campaignId: uuid,
  expectedRecipientCount: z.number().int().min(1),
});

export const createCampaignFromSelectionSchema = z.object({
  name: campaignNameSchema.optional(),
  scope: bulkScopeSchema,
});

export const addContactsToCampaignSchema = z.object({
  campaignId: uuid.optional(),
  contactIds: z.array(uuid).min(1).max(200),
});

export const removeContactsFromCampaignSchema = z.object({
  campaignId: uuid,
  contactIds: z.array(uuid).min(1).max(200),
});

export const listCampaignMessagesSchema = z.object({
  campaignId: uuid,
  status: z.enum(EMAIL_MESSAGE_STATUSES).optional(),
  page: z.number().int().min(1).max(100_000).default(1),
});

export const campaignMessageSchema = z.object({ campaignId: uuid, messageId: uuid });

/** Aperçu de l'éditeur : contenu non enregistré, contact réel (du workspace) ou fictif (`null`). */
export const renderPreviewSchema = z.object({
  subject: emailSubjectSchema,
  previewText: emailPreviewTextSchema.nullable().default(null),
  content: emailContentSchema,
  contactId: uuid.nullable().default(null),
});
