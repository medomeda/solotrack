import { z } from "zod";

import { STARTER_TEMPLATE_KEYS } from "@/server/email/starter-templates";
import { campaignNameSchema } from "@/server/schemas/email-campaigns";

// Modèles (ADR 008 §18, spec Phase 3 §12.2) : aucune règle propre. Le nom suit celui d'une Campagne
// (1 à 120 caractères, EMAIL_TEMPLATE_NAME_MAX_LENGTH = EMAIL_CAMPAIGN_NAME_MAX_LENGTH) ; l'objet, l'aperçu et le
// contenu sont copiés depuis une Campagne déjà validée par `emailSubjectSchema`, `emailPreviewTextSchema` et
// `emailContentSchema`, relus par `parseStoredEmailContent`.

const uuid = z.uuid("Identifiant invalide");

export const templateNameSchema = campaignNameSchema;

export const templateIdSchema = z.object({ templateId: uuid });

export const saveCampaignAsTemplateSchema = z.object({ campaignId: uuid, name: templateNameSchema });

/** Modèle de départ (ADR 008 §19) : clé connue seulement ; inconnue ou absente = `VALIDATION`. */
export const starterKeySchema = z.object({ starterKey: z.enum(STARTER_TEMPLATE_KEYS) });

export const renameTemplateSchema = z.object({ templateId: uuid, name: templateNameSchema });
export type RenameTemplateData = z.output<typeof renameTemplateSchema>;
export type SaveCampaignAsTemplateData = z.output<typeof saveCampaignAsTemplateSchema>;
