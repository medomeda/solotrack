/**
 * Modèles d'e-mails (ADR 008 §18, spec Phase 3 §12.3) : copie réutilisable de l'objet, du texte d'aperçu et des blocs
 * d'une Campagne. Copie à l'usage, jamais de lien vivant ; `email_campaigns.template_id` ne sert qu'au comptage.
 * Toute requête filtre `workspace_id` ; un identifiant inconnu ou d'un autre workspace donne `NOT_FOUND`.
 * Aucune Activité (un Modèle n'est pas une action sur un contact) : journal structuré seulement, sans contenu.
 */
import { and, count, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";

import { EMAIL_TEMPLATES_MAX } from "@/db/constants";
import { emailCampaigns, emailTemplates } from "@/db/schema";
import { db } from "@/lib/db";
import { isForeignKeyViolation, isUniqueViolation } from "@/lib/db-errors";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import { getStarterTemplate, type StarterKey } from "@/server/email/starter-templates";
import type { EmailBlock, EmailContent } from "@/server/schemas/email-content";
import { emailContentSchema, parseStoredEmailContent } from "@/server/schemas/email-content";
import type {
  PreviewTemplateData,
  RenameTemplateData,
  SaveCampaignAsTemplateData,
} from "@/server/schemas/email-templates";
import { type RenderedPreview, renderPreviewEmail } from "@/server/services/email-test";
import type { WorkspaceContext } from "@/server/services/workspace-context";

export type TemplateSummary = {
  id: string;
  name: string;
  subject: string;
  /** Types des blocs, dans l'ordre (silhouette) ; vide si le contenu stocké est illisible. Jamais de HTML. */
  blockTypes: EmailBlock["type"][];
  /** Campagnes existantes du workspace créées depuis ce Modèle (tous statuts). */
  usageCount: number;
  updatedAt: string;
};

const EMPTY_CONTENT_MESSAGE = "Ajoutez au moins un bloc avant d'enregistrer un Modèle";
const LIMIT_MESSAGE = `${EMAIL_TEMPLATES_MAX} Modèles au maximum : supprimez-en un`;
const UNREADABLE_CAMPAIGN_MESSAGE = "Le contenu de cette Campagne n'est plus lisible";
const UNREADABLE_TEMPLATE_MESSAGE = "Ce Modèle n'est plus lisible";

function logFailure(event: string, ctx: WorkspaceContext, error: unknown): void {
  log("error", event, {
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    errorName: error instanceof Error ? error.name : "unknown",
  });
}

/* -------------------------------------------------------------------------- */
/* Lecture                                                                    */
/* -------------------------------------------------------------------------- */

export async function listTemplates(ctx: WorkspaceContext): Promise<TemplateSummary[]> {
  const rows = await db
    .select({
      id: emailTemplates.id,
      name: emailTemplates.name,
      subject: emailTemplates.subject,
      content: emailTemplates.content,
      updatedAt: emailTemplates.updatedAt,
    })
    .from(emailTemplates)
    .where(eq(emailTemplates.workspaceId, ctx.workspaceId))
    .orderBy(desc(emailTemplates.updatedAt), desc(emailTemplates.id));
  if (rows.length === 0) return [];

  // Comptage filtré par workspace des deux côtés (index partiel `email_campaigns_workspace_template_idx`)
  const usage = await db
    .select({ templateId: emailCampaigns.templateId, total: count() })
    .from(emailCampaigns)
    .where(
      and(
        eq(emailCampaigns.workspaceId, ctx.workspaceId),
        isNotNull(emailCampaigns.templateId),
        inArray(
          emailCampaigns.templateId,
          rows.map((row) => row.id),
        ),
      ),
    )
    .groupBy(emailCampaigns.templateId);
  const usageById = new Map(usage.map((row) => [row.templateId, row.total]));

  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    subject: row.subject,
    blockTypes: parseStoredEmailContent(row.content)?.blocks.map((block) => block.type) ?? [],
    usageCount: usageById.get(row.id) ?? 0,
    updatedAt: row.updatedAt.toISOString(),
  }));
}

/** Prénom d'exemple de l'aperçu d'un Modèle : montre où la variable {{prenom}} est remplacée. */
export const PREVIEW_SAMPLE_FIRST_NAME = "Awa";

/**
 * Aperçu d'un Modèle du workspace OU d'un Modèle de départ, SANS créer de brouillon : rendu complet (Profil de marque,
 * pied de page légal) avec le prénom d'exemple. LECTURE SEULE : ni Campagne, ni Modèle, ni Activité, ni message, ni
 * compteur de plafond. Modèle inconnu ou d'un autre workspace : `NOT_FOUND` ; contenu illisible : `VALIDATION` /
 * `content_invalid` ; clé de départ inconnue (appel direct, hors Zod) : `VALIDATION`.
 */
export async function previewTemplate(
  ctx: WorkspaceContext,
  data: PreviewTemplateData,
): Promise<Result<RenderedPreview>> {
  try {
    let source: { subject: string; previewText: string | null; content: unknown };
    if ("templateId" in data) {
      const [template] = await db
        .select({
          subject: emailTemplates.subject,
          previewText: emailTemplates.previewText,
          content: emailTemplates.content,
        })
        .from(emailTemplates)
        .where(and(eq(emailTemplates.workspaceId, ctx.workspaceId), eq(emailTemplates.id, data.templateId)))
        .limit(1);
      if (!template) return fail("NOT_FOUND");
      source = template;
    } else {
      const starter = getStarterTemplate(data.starterKey);
      if (!starter) return fail("VALIDATION");
      // Copie profonde : la constante gelée n'est jamais transmise telle quelle
      source = {
        subject: starter.subject,
        previewText: starter.previewText || null,
        content: structuredClone(starter.content),
      };
    }

    const content = parseStoredEmailContent(source.content);
    if (!content) return fail("VALIDATION", { reason: "content_invalid" }, UNREADABLE_TEMPLATE_MESSAGE);

    return ok(
      await renderPreviewEmail(ctx, {
        subject: source.subject,
        previewText: source.previewText,
        content,
        contact: { firstName: PREVIEW_SAMPLE_FIRST_NAME },
      }),
    );
  } catch (e) {
    logFailure("email.template.preview_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/* -------------------------------------------------------------------------- */
/* Écritures                                                                  */
/* -------------------------------------------------------------------------- */

/** Copie objet, aperçu et contenu de la Campagne (relue en base, tout statut) dans un nouveau Modèle. */
export async function saveCampaignAsTemplate(
  ctx: WorkspaceContext,
  data: SaveCampaignAsTemplateData,
): Promise<Result<{ id: string }>> {
  try {
    return await db.transaction(async (tx) => {
      const [campaign] = await tx
        .select({
          subject: emailCampaigns.subject,
          previewText: emailCampaigns.previewText,
          content: emailCampaigns.content,
        })
        .from(emailCampaigns)
        .where(and(eq(emailCampaigns.workspaceId, ctx.workspaceId), eq(emailCampaigns.id, data.campaignId)))
        .limit(1);
      if (!campaign) return fail("NOT_FOUND");

      const content = parseStoredEmailContent(campaign.content);
      if (!content) return fail("VALIDATION", { reason: "content_invalid" }, UNREADABLE_CAMPAIGN_MESSAGE);
      if (content.blocks.length === 0) return fail("VALIDATION", { reason: "content_empty" }, EMPTY_CONTENT_MESSAGE);

      const [existing] = await tx
        .select({ total: count() })
        .from(emailTemplates)
        .where(eq(emailTemplates.workspaceId, ctx.workspaceId));
      if ((existing?.total ?? 0) >= EMAIL_TEMPLATES_MAX) {
        return fail("VALIDATION", { reason: "template_limit" }, LIMIT_MESSAGE);
      }

      const [created] = await tx
        .insert(emailTemplates)
        .values({
          workspaceId: ctx.workspaceId,
          name: data.name,
          subject: campaign.subject,
          previewText: campaign.previewText,
          content,
          createdBy: ctx.userId,
        })
        .returning({ id: emailTemplates.id });
      if (!created) throw new Error("template_insert_empty");
      log("info", "email.template.created", {
        workspaceId: ctx.workspaceId,
        userId: ctx.userId,
        templateId: created.id,
        campaignId: data.campaignId,
      });
      return ok({ id: created.id });
    });
  } catch (e) {
    if (isUniqueViolation(e)) return fail("NAME_TAKEN");
    logFailure("email.template.create_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/**
 * Insère un brouillon copié (Modèle du workspace ou Modèle de départ) : workspace et auteur issus du contexte, ciblage
 * vide (valeurs par défaut de la table). `content` doit déjà être validé.
 */
async function insertCopiedDraft(
  ctx: WorkspaceContext,
  copy: { name: string; subject: string; previewText: string | null; content: EmailContent; templateId: string | null },
): Promise<{ id: string }> {
  const [created] = await db
    .insert(emailCampaigns)
    .values({ workspaceId: ctx.workspaceId, ...copy, createdBy: ctx.userId })
    .returning({ id: emailCampaigns.id });
  if (!created) throw new Error("campaign_insert_empty");
  return created;
}

/** Nouveau brouillon copié du Modèle (nom, objet, aperçu, contenu), ciblage vide, `template_id` posé. */
export async function createCampaignFromTemplate(
  ctx: WorkspaceContext,
  templateId: string,
): Promise<Result<{ id: string }>> {
  try {
    const [template] = await db
      .select({
        id: emailTemplates.id,
        name: emailTemplates.name,
        subject: emailTemplates.subject,
        previewText: emailTemplates.previewText,
        content: emailTemplates.content,
      })
      .from(emailTemplates)
      .where(and(eq(emailTemplates.workspaceId, ctx.workspaceId), eq(emailTemplates.id, templateId)))
      .limit(1);
    if (!template) return fail("NOT_FOUND");

    const content = parseStoredEmailContent(template.content);
    if (!content) return fail("VALIDATION", { reason: "content_invalid" }, UNREADABLE_TEMPLATE_MESSAGE);

    const created = await insertCopiedDraft(ctx, {
      name: template.name,
      subject: template.subject,
      previewText: template.previewText,
      content,
      templateId: template.id,
    });
    log("info", "email.template.used", {
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      templateId: template.id,
      campaignId: created.id,
    });
    return ok({ id: created.id });
  } catch (e) {
    // Modèle supprimé entre la lecture et l'insertion : la clé étrangère composite refuse la Campagne
    if (isForeignKeyViolation(e)) return fail("NOT_FOUND");
    logFailure("email.template.use_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/**
 * Modèle de départ (ADR 008 §19) : nouveau brouillon copié de la constante (nom, objet, aperçu, contenu), ciblage vide,
 * `template_id` NUL (la clé étrangère ne vise que `email_templates` du workspace). Le contenu est revalidé sur une copie
 * profonde : la constante gelée n'est jamais partagée ni mutée. Aucune Activité ; journal `email.starter.used`.
 */
export async function createCampaignFromStarter(
  ctx: WorkspaceContext,
  starterKey: StarterKey,
): Promise<Result<{ id: string }>> {
  try {
    const starter = getStarterTemplate(starterKey);
    if (!starter) return fail("VALIDATION");
    const content = emailContentSchema.parse(structuredClone(starter.content));

    const created = await insertCopiedDraft(ctx, {
      name: starter.name,
      subject: starter.subject,
      previewText: starter.previewText || null,
      content,
      templateId: null,
    });
    log("info", "email.starter.used", {
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      starterKey,
      campaignId: created.id,
    });
    return ok({ id: created.id });
  } catch (e) {
    logFailure("email.starter.use_failed", ctx, e);
    return fail("INTERNAL");
  }
}

export async function renameTemplate(ctx: WorkspaceContext, data: RenameTemplateData): Promise<Result<{ id: string }>> {
  try {
    const [row] = await db
      .update(emailTemplates)
      .set({ name: data.name })
      .where(and(eq(emailTemplates.workspaceId, ctx.workspaceId), eq(emailTemplates.id, data.templateId)))
      .returning({ id: emailTemplates.id });
    if (!row) return fail("NOT_FOUND");
    return ok({ id: row.id });
  } catch (e) {
    if (isUniqueViolation(e)) return fail("NAME_TAKEN");
    logFailure("email.template.rename_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/**
 * Détache les Campagnes (sans toucher leur `updated_at`), puis supprime le Modèle, dans une transaction.
 * Le Modèle est d'abord verrouillé (`FOR UPDATE`) : une utilisation concurrente attend puis échoue sur la clé
 * étrangère, ou se termine avant et sa Campagne est détachée.
 */
export async function deleteTemplate(
  ctx: WorkspaceContext,
  templateId: string,
): Promise<Result<{ id: string; detachedCount: number }>> {
  try {
    return await db.transaction(async (tx) => {
      const [template] = await tx
        .select({ id: emailTemplates.id })
        .from(emailTemplates)
        .where(and(eq(emailTemplates.workspaceId, ctx.workspaceId), eq(emailTemplates.id, templateId)))
        .limit(1)
        .for("update");
      if (!template) return fail("NOT_FOUND");

      const detached = await tx
        .update(emailCampaigns)
        // `updated_at = updated_at` : neutralise `$onUpdate`, la Campagne n'a pas été modifiée
        .set({ templateId: null, updatedAt: sql`${emailCampaigns.updatedAt}` })
        .where(and(eq(emailCampaigns.workspaceId, ctx.workspaceId), eq(emailCampaigns.templateId, templateId)))
        .returning({ id: emailCampaigns.id });

      const deleted = await tx
        .delete(emailTemplates)
        .where(and(eq(emailTemplates.workspaceId, ctx.workspaceId), eq(emailTemplates.id, templateId)))
        .returning({ id: emailTemplates.id });
      if (deleted.length === 0) throw new Error("template_delete_empty");

      log("info", "email.template.deleted", {
        workspaceId: ctx.workspaceId,
        userId: ctx.userId,
        templateId,
        detachedCount: detached.length,
      });
      return ok({ id: templateId, detachedCount: detached.length });
    });
  } catch (e) {
    logFailure("email.template.delete_failed", ctx, e);
    return fail("INTERNAL");
  }
}
