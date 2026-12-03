"use server";

import { z } from "zod";

import { ok, type Result } from "@/lib/result";
import { runAction } from "@/server/actions/run-action";
import {
  renameTemplateSchema,
  saveCampaignAsTemplateSchema,
  starterKeySchema,
  templateIdSchema,
} from "@/server/schemas/email-templates";
import {
  createCampaignFromStarter,
  createCampaignFromTemplate,
  deleteTemplate,
  listTemplates,
  renameTemplate,
  saveCampaignAsTemplate,
  type TemplateSummary,
} from "@/server/services/email-templates";

const PATHS = ["/emails/modeles", "/emails/campagnes"] as const;

/** Tous les rôles. Sortie : `TemplateSummary[]` (`blockTypes` pour la silhouette, `usageCount`), du plus récent au plus ancien. */
export async function listTemplatesAction(input?: unknown): Promise<Result<TemplateSummary[]>> {
  return runAction(input ?? {}, z.object({}), "read", async (ctx) => ok(await listTemplates(ctx)));
}

/**
 * Entrée : `{ campaignId, name }`. Rôle : admin ou éditeur. Copie la version EN BASE de la Campagne (tout statut).
 * Erreurs : `NOT_FOUND` ; `VALIDATION` avec `details.reason` = `content_empty` | `content_invalid` | `template_limit` ;
 * `NAME_TAKEN` (nom déjà pris, sans tenir compte de la casse). Sortie : `{ id }` du Modèle.
 */
export async function saveCampaignAsTemplateAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(
    input,
    saveCampaignAsTemplateSchema,
    "write",
    (ctx, data) => saveCampaignAsTemplate(ctx, data),
    PATHS,
  );
}

/**
 * Entrée : `{ templateId }`. Rôle : admin ou éditeur. Crée un brouillon copié du Modèle (ciblage vide).
 * Sortie : `{ id }` de la Campagne (ouvrir `/emails/campagnes/[id]`). `VALIDATION` / `content_invalid` si illisible.
 */
export async function createCampaignFromTemplateAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(
    input,
    templateIdSchema,
    "write",
    (ctx, data) => createCampaignFromTemplate(ctx, data.templateId),
    PATHS,
  );
}

/**
 * Entrée : `{ starterKey }` (clé `starter:…` d'un Modèle de départ ; inconnue ou absente = `VALIDATION`).
 * Rôle : admin ou éditeur. Crée un brouillon copié du Modèle de départ (ciblage vide, sans lien vers `email_templates`).
 * Sortie : `{ id }` de la Campagne (ouvrir `/emails/campagnes/[id]`).
 */
export async function createCampaignFromStarterAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(
    input,
    starterKeySchema,
    "write",
    (ctx, data) => createCampaignFromStarter(ctx, data.starterKey),
    PATHS,
  );
}

/** Entrée : `{ templateId, name }`. Rôle : admin ou éditeur. `NAME_TAKEN` si le nom est déjà pris. */
export async function renameTemplateAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input, renameTemplateSchema, "write", (ctx, data) => renameTemplate(ctx, data), PATHS);
}

/** Entrée : `{ templateId }`. Rôle : admin (droit `delete`). Les Campagnes créées depuis le Modèle sont détachées, intactes. */
export async function deleteTemplateAction(input: unknown): Promise<Result<{ id: string; detachedCount: number }>> {
  return runAction(input, templateIdSchema, "delete", (ctx, data) => deleteTemplate(ctx, data.templateId), PATHS);
}
