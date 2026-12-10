/**
 * Campagnes d'e-mails (ADR 008 §5) : brouillon, ciblage à quatre modes, récapitulatif des exclus, lancement figé,
 * annulation, renvoi des échecs, duplication. Toute requête filtre `workspace_id` ; le contenu n'est modifiable qu'en
 * brouillon (`UPDATE … WHERE status = 'draft'`). Les messages (une ligne par destinataire) sont la liste figée.
 */
import { and, asc, desc, eq, inArray, type SQL, sql } from "drizzle-orm";

import type { EmailMessageStatus, EmailSkipReason, EmailTargetMode } from "@/db/constants";
import {
  brandProfiles,
  contacts,
  emailCampaignSelection,
  emailCampaigns,
  emailMessages,
  organization,
  segments,
  tags,
} from "@/db/schema";
import { db } from "@/lib/db";
import { placeholderIssues } from "@/lib/email-placeholders";
import { findForbiddenTokens } from "@/lib/email-variables";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import { readEmailEnv } from "@/server/email/config";
import type { BulkScope } from "@/server/schemas/contact-bulk";
import { contactFiltersSchema } from "@/server/schemas/contact-filters";
import { type CampaignTargetInput, EMAIL_PAGE_SIZE, type UpdateCampaignData } from "@/server/schemas/email-campaigns";
import { EMPTY_EMAIL_CONTENT, type EmailContent, parseStoredEmailContent } from "@/server/schemas/email-content";
import { parseStoredSegmentFilters } from "@/server/schemas/segments";
import { resolveScope } from "@/server/services/contact-bulk";
import { buildContactFilterCondition } from "@/server/services/contact-filters";
import { completeSender, effectiveLimits, loadEmailSettingsRow } from "@/server/services/email-settings";
import { getUsageSummary } from "@/server/services/email-usage";
import { exclusionReasonSql } from "@/server/services/marketing-eligibility";
import { dropStaleIds, loadCatalog } from "@/server/services/segments";
import type { WorkspaceContext } from "@/server/services/workspace-context";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

function errName(e: unknown): string {
  return e instanceof Error ? e.name : "unknown";
}

/* -------------------------------------------------------------------------- */
/* Types exposés                                                              */
/* -------------------------------------------------------------------------- */

export type CampaignProgress = Record<EmailMessageStatus, number>;

export type CampaignSummary = {
  id: string;
  name: string;
  subject: string;
  status: string;
  targetMode: EmailTargetMode | null;
  targetLabel: string | null;
  recipientCount: number | null;
  excludedCounts: Record<string, number> | null;
  createdAt: string;
  updatedAt: string;
  launchedAt: string | null;
  completedAt: string | null;
  cancelledAt: string | null;
  progress: CampaignProgress;
  /** « Envoyée avec échecs » : statut `sent` et au moins un message `failed` (déduit). */
  hasFailures: boolean;
};

export type CampaignDetail = CampaignSummary & {
  previewText: string | null;
  content: EmailContent;
  /** Le contenu stocké est illisible (le lancement le refuse). */
  isContentInvalid: boolean;
  targetSegmentId: string | null;
  targetTagIds: string[];
  selectionCount: number;
  /** `segment_missing` : le Segment ciblé a été supprimé. */
  targetIssue: "segment_missing" | null;
  /** Une partie des critères du Segment ou des Étiquettes n'existe plus (ignorée et comptée). */
  ignoredCriteria: number;
  /** « N envoyés sur M, reprise demain » : restant et jour de reprise (Paris) quand le plafond est atteint. */
  remaining: number;
  resumesOn: string | null;
  isSimulated: boolean;
};

export type RecipientPreview = {
  recipientCount: number;
  excludedCount: number;
  excludedByReason: Record<EmailSkipReason, number>;
  targetLabel: string | null;
  ignoredCriteria: number;
  excluded: Array<{
    contactId: string;
    firstName: string | null;
    lastName: string | null;
    email: string;
    reason: EmailSkipReason;
  }>;
  page: number;
  pageSize: number;
  totalPages: number;
};

const ZERO_PROGRESS: CampaignProgress = {
  queued: 0,
  sending: 0,
  sent: 0,
  delivered: 0,
  bounced: 0,
  complained: 0,
  failed: 0,
  excluded: 0,
  skipped: 0,
  cancelled: 0,
};

const CAMPAIGN_COLUMNS = {
  id: emailCampaigns.id,
  name: emailCampaigns.name,
  subject: emailCampaigns.subject,
  previewText: emailCampaigns.previewText,
  content: emailCampaigns.content,
  status: emailCampaigns.status,
  targetMode: emailCampaigns.targetMode,
  targetSegmentId: emailCampaigns.targetSegmentId,
  targetTagIds: emailCampaigns.targetTagIds,
  targetLabel: emailCampaigns.targetLabel,
  recipientCount: emailCampaigns.recipientCount,
  excludedCounts: emailCampaigns.excludedCounts,
  createdAt: emailCampaigns.createdAt,
  updatedAt: emailCampaigns.updatedAt,
  launchedAt: emailCampaigns.launchedAt,
  completedAt: emailCampaigns.completedAt,
  cancelledAt: emailCampaigns.cancelledAt,
};
type CampaignRow = {
  id: string;
  name: string;
  subject: string;
  previewText: string | null;
  content: Record<string, unknown>;
  status: string;
  targetMode: string | null;
  targetSegmentId: string | null;
  targetTagIds: string[];
  targetLabel: string | null;
  recipientCount: number | null;
  excludedCounts: Record<string, number> | null;
  createdAt: Date;
  updatedAt: Date;
  launchedAt: Date | null;
  completedAt: Date | null;
  cancelledAt: Date | null;
};

function toTargetMode(value: string | null): EmailTargetMode | null {
  return value === "segment" || value === "tags" || value === "selection" || value === "all" ? value : null;
}

async function progressOf(workspaceId: string, campaignIds: string[]): Promise<Map<string, CampaignProgress>> {
  const map = new Map<string, CampaignProgress>();
  if (campaignIds.length === 0) return map;
  const rows = await db
    .select({ campaignId: emailMessages.campaignId, status: emailMessages.status, total: sql<number>`count(*)::int` })
    .from(emailMessages)
    .where(
      and(
        eq(emailMessages.workspaceId, workspaceId),
        eq(emailMessages.kind, "campaign"),
        inArray(emailMessages.campaignId, campaignIds),
      ),
    )
    .groupBy(emailMessages.campaignId, emailMessages.status);
  for (const row of rows) {
    // Toujours présent (filtre `kind = 'campaign'`, CHECK `email_messages_parent_ck`) : garde de typage seulement
    if (row.campaignId === null) continue;
    const progress = map.get(row.campaignId) ?? { ...ZERO_PROGRESS };
    if (row.status in progress) progress[row.status as EmailMessageStatus] = row.total;
    map.set(row.campaignId, progress);
  }
  return map;
}

function toSummary(row: CampaignRow, progress: CampaignProgress): CampaignSummary {
  return {
    id: row.id,
    name: row.name,
    subject: row.subject,
    status: row.status,
    targetMode: toTargetMode(row.targetMode),
    targetLabel: row.targetLabel,
    recipientCount: row.recipientCount,
    excludedCounts: row.excludedCounts,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    launchedAt: row.launchedAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    progress,
    hasFailures: row.status === "sent" && progress.failed > 0,
  };
}

/* -------------------------------------------------------------------------- */
/* Lectures                                                                   */
/* -------------------------------------------------------------------------- */

export async function listCampaigns(ctx: WorkspaceContext): Promise<CampaignSummary[]> {
  const rows = await db
    .select(CAMPAIGN_COLUMNS)
    .from(emailCampaigns)
    .where(eq(emailCampaigns.workspaceId, ctx.workspaceId))
    .orderBy(desc(emailCampaigns.createdAt), desc(emailCampaigns.id));
  const progress = await progressOf(
    ctx.workspaceId,
    rows.map((row) => row.id),
  );
  return rows.map((row) => toSummary(row, progress.get(row.id) ?? { ...ZERO_PROGRESS }));
}

async function loadCampaignRow(executor: Pick<typeof db, "select">, workspaceId: string, id: string) {
  const [row] = await executor
    .select(CAMPAIGN_COLUMNS)
    .from(emailCampaigns)
    .where(and(eq(emailCampaigns.workspaceId, workspaceId), eq(emailCampaigns.id, id)))
    .limit(1);
  return row ?? null;
}

export async function getCampaign(ctx: WorkspaceContext, id: string): Promise<CampaignDetail | null> {
  const row = await loadCampaignRow(db, ctx.workspaceId, id);
  if (!row) return null;
  const progress = (await progressOf(ctx.workspaceId, [id])).get(id) ?? { ...ZERO_PROGRESS };
  const parsedContent = parseStoredEmailContent(row.content);

  const [selection] = await db
    .select({ total: sql<number>`count(*)::int` })
    .from(emailCampaignSelection)
    .where(and(eq(emailCampaignSelection.workspaceId, ctx.workspaceId), eq(emailCampaignSelection.campaignId, id)));

  let targetIssue: CampaignDetail["targetIssue"] = null;
  let ignoredCriteria = 0;
  if (row.status === "draft") {
    const resolved = await candidateCondition(ctx, row);
    if (!resolved.success) targetIssue = resolved.details?.reason === "segment_missing" ? "segment_missing" : null;
    else ignoredCriteria = resolved.data.ignoredCriteria;
  }

  const remaining = progress.queued + progress.sending;
  let resumesOn: string | null = null;
  if (row.status === "sending" && progress.queued > 0) {
    const settings = await loadEmailSettingsRow(ctx.workspaceId);
    resumesOn = (await getUsageSummary(ctx.workspaceId, effectiveLimits(settings))).resumesOn;
  }
  const [simulated] = await db
    .select({ one: sql<number>`1` })
    .from(emailMessages)
    .where(
      and(
        eq(emailMessages.workspaceId, ctx.workspaceId),
        eq(emailMessages.campaignId, id),
        eq(emailMessages.transport, "simulated"),
      ),
    )
    .limit(1);

  return {
    ...toSummary(row, progress),
    previewText: row.previewText,
    content: parsedContent ?? EMPTY_EMAIL_CONTENT,
    isContentInvalid: parsedContent === null,
    targetSegmentId: row.targetSegmentId,
    targetTagIds: row.targetTagIds,
    selectionCount: selection?.total ?? 0,
    targetIssue,
    ignoredCriteria,
    remaining,
    resumesOn,
    isSimulated: Boolean(simulated),
  };
}

/* -------------------------------------------------------------------------- */
/* Brouillon                                                                  */
/* -------------------------------------------------------------------------- */

export async function createCampaign(ctx: WorkspaceContext, name: string): Promise<Result<{ id: string }>> {
  try {
    const [row] = await db
      .insert(emailCampaigns)
      .values({ workspaceId: ctx.workspaceId, name, createdBy: ctx.userId })
      .returning({ id: emailCampaigns.id });
    if (!row) return fail("INTERNAL");
    return ok({ id: row.id });
  } catch (e) {
    log("error", "email.campaign.create_failed", { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

const NOT_DRAFT_MESSAGE = "Cette Campagne n'est plus modifiable : dupliquez-la pour en créer une nouvelle version.";

export async function updateCampaign(ctx: WorkspaceContext, data: UpdateCampaignData): Promise<Result<{ id: string }>> {
  try {
    const set: Partial<typeof emailCampaigns.$inferInsert> = {};
    if (data.name !== undefined) set.name = data.name;
    if (data.subject !== undefined) set.subject = data.subject;
    if (data.previewText !== undefined) set.previewText = data.previewText?.trim() ? data.previewText : null;
    if (data.content !== undefined) set.content = data.content;

    return await db.transaction(async (tx) => {
      if (data.target !== undefined) {
        const targetSet = await targetColumns(tx, ctx, data.target);
        if (!targetSet.success) return targetSet;
        Object.assign(set, targetSet.data);
      }
      const updated = await tx
        .update(emailCampaigns)
        .set({ ...set, updatedAt: new Date() })
        .where(
          and(
            eq(emailCampaigns.workspaceId, ctx.workspaceId),
            eq(emailCampaigns.id, data.campaignId),
            eq(emailCampaigns.status, "draft"),
          ),
        )
        .returning({ id: emailCampaigns.id });
      if (updated.length === 0) {
        const existing = await loadCampaignRow(tx, ctx.workspaceId, data.campaignId);
        return existing ? fail("VALIDATION", { reason: "not_draft" }, NOT_DRAFT_MESSAGE) : fail("NOT_FOUND");
      }
      // Hors du mode « sélection » la liste fixe n'a plus de sens : on la vide (pas d'état caché)
      if (data.target !== undefined && data.target?.mode !== "selection") {
        await tx
          .delete(emailCampaignSelection)
          .where(
            and(
              eq(emailCampaignSelection.workspaceId, ctx.workspaceId),
              eq(emailCampaignSelection.campaignId, data.campaignId),
            ),
          );
      }
      return ok({ id: data.campaignId });
    });
  } catch (e) {
    log("error", "email.campaign.update_failed", { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

/** Colonnes de ciblage ; Segment et Étiquettes revérifiés DANS le workspace (un identifiant étranger ne correspond à rien). */
async function targetColumns(
  tx: Tx,
  ctx: WorkspaceContext,
  target: CampaignTargetInput | null,
): Promise<Result<Partial<typeof emailCampaigns.$inferInsert>>> {
  const cleared = { targetMode: null, targetSegmentId: null, targetTagIds: [] as string[] };
  if (target === null) return ok(cleared);
  if (target.mode === "segment") {
    const [segment] = await tx
      .select({ id: segments.id })
      .from(segments)
      .where(and(eq(segments.workspaceId, ctx.workspaceId), eq(segments.id, target.segmentId)))
      .limit(1);
    if (!segment) return fail("NOT_FOUND");
    return ok({ ...cleared, targetMode: "segment", targetSegmentId: segment.id });
  }
  if (target.mode === "tags") {
    const found = await tx
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.workspaceId, ctx.workspaceId), inArray(tags.id, target.tagIds)));
    if (found.length === 0) return fail("NOT_FOUND");
    return ok({ ...cleared, targetMode: "tags", targetTagIds: found.map((tag) => tag.id) });
  }
  return ok({ ...cleared, targetMode: target.mode });
}

export async function deleteCampaign(ctx: WorkspaceContext, id: string): Promise<Result<{ id: string }>> {
  try {
    const row = await loadCampaignRow(db, ctx.workspaceId, id);
    if (!row) return fail("NOT_FOUND");
    if (row.status === "sending") {
      return fail(
        "VALIDATION",
        { reason: "sending" },
        "Annulez d'abord l'envoi en cours avant de supprimer la Campagne.",
      );
    }
    await db
      .delete(emailCampaigns)
      .where(and(eq(emailCampaigns.workspaceId, ctx.workspaceId), eq(emailCampaigns.id, id)));
    log("info", "email.campaign.deleted", { workspaceId: ctx.workspaceId, userId: ctx.userId, campaignId: id });
    return ok({ id });
  } catch (e) {
    log("error", "email.campaign.delete_failed", { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

/** Copie contenu et ciblage (hors sélection fixe, à revalider) dans un nouveau brouillon ; aucun message copié. */
export async function duplicateCampaign(ctx: WorkspaceContext, id: string): Promise<Result<{ id: string }>> {
  try {
    const row = await loadCampaignRow(db, ctx.workspaceId, id);
    if (!row) return fail("NOT_FOUND");
    const mode = toTargetMode(row.targetMode);
    const keepsTarget = mode === "segment" || mode === "tags" || mode === "all";
    const copyName = `${row.name} (copie)`.slice(0, 120);
    const [created] = await db
      .insert(emailCampaigns)
      .values({
        workspaceId: ctx.workspaceId,
        name: copyName,
        subject: row.subject,
        previewText: row.previewText,
        content: row.content,
        targetMode: keepsTarget ? mode : null,
        targetSegmentId: keepsTarget && mode === "segment" ? row.targetSegmentId : null,
        targetTagIds: keepsTarget && mode === "tags" ? row.targetTagIds : [],
        createdBy: ctx.userId,
      })
      .returning({ id: emailCampaigns.id });
    return created ? ok({ id: created.id }) : fail("INTERNAL");
  } catch (e) {
    log("error", "email.campaign.duplicate_failed", { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

/* -------------------------------------------------------------------------- */
/* Liste fixe (mode « sélection »)                                            */
/* -------------------------------------------------------------------------- */

/** Brouillon depuis la Liste : « sur la sélection ou tous les résultats du filtre ». Instantané pris maintenant. */
export async function createCampaignFromSelection(
  ctx: WorkspaceContext,
  data: { name?: string; scope: BulkScope },
): Promise<Result<{ id: string; selectionCount: number }>> {
  try {
    return await db.transaction(async (tx) => {
      const scope = await resolveScope(tx, ctx, data.scope);
      if (!scope.success) return scope;
      const [campaign] = await tx
        .insert(emailCampaigns)
        .values({
          workspaceId: ctx.workspaceId,
          name: data.name ?? "Nouvelle campagne",
          targetMode: "selection",
          createdBy: ctx.userId,
        })
        .returning({ id: emailCampaigns.id });
      if (!campaign) throw new Error("campaign_insert_empty");
      const inserted = await tx.execute(sql`
        insert into ${emailCampaignSelection} (workspace_id, campaign_id, contact_id)
        select ${contacts.workspaceId}, ${campaign.id}::uuid, ${contacts.id} from ${contacts}
        where ${scope.data.where}
        on conflict do nothing
        returning contact_id`);
      return ok({ id: campaign.id, selectionCount: inserted.rows.length });
    });
  } catch (e) {
    log("error", "email.campaign.from_selection_failed", { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

/** « Ajouter à une campagne » (fiche) : ajoute à un brouillon existant (ciblage vide ou « sélection ») ou en crée un. */
export async function addContactsToCampaign(
  ctx: WorkspaceContext,
  data: { campaignId?: string; contactIds: string[] },
): Promise<Result<{ id: string; selectionCount: number; created: boolean }>> {
  try {
    return await db.transaction(async (tx) => {
      const found = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.workspaceId, ctx.workspaceId), inArray(contacts.id, data.contactIds)));
      if (found.length === 0) return fail("NOT_FOUND");

      let campaignId = data.campaignId;
      let created = false;
      if (campaignId) {
        const [row] = await tx
          .select({ status: emailCampaigns.status, targetMode: emailCampaigns.targetMode })
          .from(emailCampaigns)
          .where(and(eq(emailCampaigns.workspaceId, ctx.workspaceId), eq(emailCampaigns.id, campaignId)))
          .limit(1)
          .for("update");
        if (!row) return fail("NOT_FOUND");
        if (row.status !== "draft") return fail("VALIDATION", { reason: "not_draft" }, NOT_DRAFT_MESSAGE);
        if (row.targetMode !== null && row.targetMode !== "selection") {
          return fail(
            "VALIDATION",
            { reason: "target_not_selection" },
            "Cette Campagne cible déjà un Segment, des Étiquettes ou tous les contacts : choisissez une autre Campagne.",
          );
        }
        await tx
          .update(emailCampaigns)
          .set({ targetMode: "selection", updatedAt: new Date() })
          .where(and(eq(emailCampaigns.workspaceId, ctx.workspaceId), eq(emailCampaigns.id, campaignId)));
      } else {
        const [campaign] = await tx
          .insert(emailCampaigns)
          .values({
            workspaceId: ctx.workspaceId,
            name: "Nouvelle campagne",
            targetMode: "selection",
            createdBy: ctx.userId,
          })
          .returning({ id: emailCampaigns.id });
        if (!campaign) throw new Error("campaign_insert_empty");
        campaignId = campaign.id;
        created = true;
      }
      await tx
        .insert(emailCampaignSelection)
        .values(found.map((c) => ({ workspaceId: ctx.workspaceId, campaignId: campaignId as string, contactId: c.id })))
        .onConflictDoNothing();
      const [count] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(emailCampaignSelection)
        .where(
          and(
            eq(emailCampaignSelection.workspaceId, ctx.workspaceId),
            eq(emailCampaignSelection.campaignId, campaignId),
          ),
        );
      return ok({ id: campaignId, selectionCount: count?.total ?? 0, created });
    });
  } catch (e) {
    log("error", "email.campaign.add_contacts_failed", { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

export async function removeContactsFromCampaign(
  ctx: WorkspaceContext,
  data: { campaignId: string; contactIds: string[] },
): Promise<Result<{ selectionCount: number }>> {
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ status: emailCampaigns.status })
        .from(emailCampaigns)
        .where(and(eq(emailCampaigns.workspaceId, ctx.workspaceId), eq(emailCampaigns.id, data.campaignId)))
        .limit(1)
        .for("update");
      if (!row) return fail("NOT_FOUND");
      if (row.status !== "draft") return fail("VALIDATION", { reason: "not_draft" }, NOT_DRAFT_MESSAGE);
      await tx
        .delete(emailCampaignSelection)
        .where(
          and(
            eq(emailCampaignSelection.workspaceId, ctx.workspaceId),
            eq(emailCampaignSelection.campaignId, data.campaignId),
            inArray(emailCampaignSelection.contactId, data.contactIds),
          ),
        );
      const [count] = await tx
        .select({ total: sql<number>`count(*)::int` })
        .from(emailCampaignSelection)
        .where(
          and(
            eq(emailCampaignSelection.workspaceId, ctx.workspaceId),
            eq(emailCampaignSelection.campaignId, data.campaignId),
          ),
        );
      return ok({ selectionCount: count?.total ?? 0 });
    });
  } catch (e) {
    log("error", "email.campaign.remove_contacts_failed", { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

/* -------------------------------------------------------------------------- */
/* Résolution des destinataires                                               */
/* -------------------------------------------------------------------------- */

type TargetRow = Pick<CampaignRow, "id" | "targetMode" | "targetSegmentId" | "targetTagIds">;
type Candidates = { where: SQL; ignoredCriteria: number; label: string };

/**
 * Ensemble CANDIDAT selon le mode, dans le workspace (Segment : filtres relus et identifiants caducs ignorés ET comptés).
 * Aucune éligibilité ici : elle est appliquée ensuite par `exclusionReasonSql` (une seule règle).
 */
async function candidateCondition(ctx: WorkspaceContext, campaign: TargetRow): Promise<Result<Candidates>> {
  const mode = toTargetMode(campaign.targetMode);
  if (mode === null) return fail("VALIDATION", { reason: "no_target" }, "Choisissez à qui envoyer cette Campagne.");

  if (mode === "all") {
    return ok({
      where: eq(contacts.workspaceId, ctx.workspaceId),
      ignoredCriteria: 0,
      label: "Tous les contacts éligibles",
    });
  }
  if (mode === "selection") {
    const [count] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(emailCampaignSelection)
      .where(
        and(
          eq(emailCampaignSelection.workspaceId, ctx.workspaceId),
          eq(emailCampaignSelection.campaignId, campaign.id),
        ),
      );
    const total = count?.total ?? 0;
    return ok({
      where: and(
        eq(contacts.workspaceId, ctx.workspaceId),
        sql`exists (select 1 from ${emailCampaignSelection} where ${emailCampaignSelection.workspaceId} = ${ctx.workspaceId}::uuid and ${emailCampaignSelection.campaignId} = ${campaign.id}::uuid and ${emailCampaignSelection.contactId} = ${contacts.id})`,
      ) as SQL,
      ignoredCriteria: 0,
      label: `Sélection de ${total} contact${total > 1 ? "s" : ""}`,
    });
  }
  const catalog = await loadCatalog(ctx);
  if (mode === "segment") {
    const [segment] = campaign.targetSegmentId
      ? await db
          .select({ name: segments.name, filters: segments.filters })
          .from(segments)
          .where(and(eq(segments.workspaceId, ctx.workspaceId), eq(segments.id, campaign.targetSegmentId)))
          .limit(1)
      : [];
    if (!segment) {
      return fail("VALIDATION", { reason: "segment_missing" }, "Segment supprimé : choisissez un autre ciblage.");
    }
    const stored = parseStoredSegmentFilters(segment.filters);
    const { filters, dropped } = dropStaleIds(stored.filters, catalog);
    return ok({
      where: buildContactFilterCondition(ctx, filters),
      ignoredCriteria: stored.invalidCount + dropped,
      label: `Segment « ${segment.name} »`,
    });
  }
  // tags : « l'une au moins » ; identifiants supprimés ignorés et comptés
  const kept = campaign.targetTagIds.filter((id) => catalog.tagIds.has(id));
  if (kept.length === 0) {
    return fail(
      "VALIDATION",
      { reason: "no_target" },
      "Les Étiquettes choisies n'existent plus : choisissez un autre ciblage.",
    );
  }
  return ok({
    where: buildContactFilterCondition(ctx, contactFiltersSchema.parse({ tagIds: kept })),
    ignoredCriteria: campaign.targetTagIds.length - kept.length,
    label: `${kept.length} Étiquette${kept.length > 1 ? "s" : ""}`,
  });
}

type ReasonCounts = { recipients: number; excluded: Record<EmailSkipReason, number> };

async function countCandidates(executor: Pick<typeof db, "select">, where: SQL): Promise<ReasonCounts> {
  const reason = exclusionReasonSql();
  const [row] = await executor
    .select({
      recipients: sql<number>`(count(*) filter (where ${reason} is null))::int`,
      unknown_consent: sql<number>`(count(*) filter (where ${reason} = 'unknown_consent'))::int`,
      unsubscribed: sql<number>`(count(*) filter (where ${reason} = 'unsubscribed'))::int`,
      unreachable: sql<number>`(count(*) filter (where ${reason} = 'unreachable'))::int`,
      invalid_email: sql<number>`(count(*) filter (where ${reason} = 'invalid_email'))::int`,
    })
    .from(contacts)
    .where(where);
  return {
    recipients: row?.recipients ?? 0,
    excluded: {
      unknown_consent: row?.unknown_consent ?? 0,
      unsubscribed: row?.unsubscribed ?? 0,
      unreachable: row?.unreachable ?? 0,
      invalid_email: row?.invalid_email ?? 0,
      campaign_cancelled: 0,
      too_late: 0,
      step_removed: 0,
    },
  };
}

/**
 * Récapitulatif avant l'envoi : « N destinataires, M exclus et pourquoi » (un `count(*) FILTER` par motif, sans charger de
 * contacts) et liste paginée des exclus. Un contact seul non éligible = 0 destinataire et son motif.
 */
export async function previewRecipients(
  ctx: WorkspaceContext,
  data: { campaignId: string; page: number },
): Promise<Result<RecipientPreview>> {
  try {
    const campaign = await loadCampaignRow(db, ctx.workspaceId, data.campaignId);
    if (!campaign) return fail("NOT_FOUND");
    const candidates = await candidateCondition(ctx, campaign);
    if (!candidates.success) return candidates;
    const counts = await countCandidates(db, candidates.data.where);
    const excludedCount = Object.values(counts.excluded).reduce((a, b) => a + b, 0);
    const totalPages = Math.max(1, Math.ceil(excludedCount / EMAIL_PAGE_SIZE));
    const page = Math.min(data.page, totalPages);
    const reason = exclusionReasonSql();
    const rows = await db
      .select({
        contactId: contacts.id,
        firstName: contacts.firstName,
        lastName: contacts.lastName,
        email: contacts.email,
        reason: sql<EmailSkipReason>`${reason}`,
      })
      .from(contacts)
      .where(and(candidates.data.where, sql`${reason} is not null`))
      .orderBy(asc(contacts.lastName), asc(contacts.email), asc(contacts.id))
      .limit(EMAIL_PAGE_SIZE)
      .offset((page - 1) * EMAIL_PAGE_SIZE);
    return ok({
      recipientCount: counts.recipients,
      excludedCount,
      excludedByReason: counts.excluded,
      targetLabel: candidates.data.label,
      ignoredCriteria: candidates.data.ignoredCriteria,
      excluded: rows,
      page,
      pageSize: EMAIL_PAGE_SIZE,
      totalPages,
    });
  } catch (e) {
    log("error", "email.campaign.preview_failed", { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

/* -------------------------------------------------------------------------- */
/* Lancement, annulation, renvoi                                              */
/* -------------------------------------------------------------------------- */

class Abort extends Error {
  constructor(readonly result: Result<never>) {
    super("abort");
  }
}

/**
 * Contrôles bloquants avant lancement (liste affichée comme les contrôles de publication du quiz). Inclut le garde-fou
 * « emplacement à remplacer » (ADR 008 §19) : mêmes messages que `draftIssues` côté éditeur (`placeholderIssues`).
 */
export function launchIssues(
  campaign: Pick<CampaignRow, "name" | "subject" | "previewText" | "content">,
  settings: Parameters<typeof completeSender>[0],
): string[] {
  const issues: string[] = [];
  if (!campaign.name.trim()) issues.push("Donnez un nom à la Campagne.");
  if (!campaign.subject.trim()) issues.push("L'objet est vide.");
  else if (findForbiddenTokens(campaign.subject).length > 0) {
    issues.push("Seule la variable prénom est autorisée dans l'objet.");
  }
  const content = parseStoredEmailContent(campaign.content);
  if (!content) issues.push("Le contenu est invalide : vérifiez les blocs et les liens (http ou https seulement).");
  else if (content.blocks.length === 0) issues.push("Ajoutez au moins un bloc de contenu.");
  for (const issue of placeholderIssues({ subject: campaign.subject, previewText: campaign.previewText, content })) {
    issues.push(issue.message);
  }
  if (!completeSender(settings)) {
    issues.push("L'Expéditeur est incomplet : renseignez-le dans Paramètres > Expéditeur.");
  }
  return issues;
}

export type LaunchResult = {
  campaignId: string;
  recipientCount: number;
  excludedCounts: Record<string, number>;
  targetLabel: string;
};

/**
 * Lancement (admin, droit `send` vérifié par l'action), UNE transaction : verrou de la ligne, refus d'un second lancement,
 * contrôles bloquants, décompte vu = décompte réel, UN `INSERT … SELECT` crée un message par contact candidat (`queued`
 * pour les éligibles, `excluded` + motif sinon ; `dedupe_key` unique), figement du ciblage, du décompte et de la marque.
 */
export async function launchCampaign(
  ctx: WorkspaceContext,
  data: { campaignId: string; expectedRecipientCount: number },
): Promise<Result<LaunchResult>> {
  try {
    const result = await db.transaction(async (tx) => {
      const [locked] = await tx
        .select({ status: emailCampaigns.status })
        .from(emailCampaigns)
        .where(and(eq(emailCampaigns.workspaceId, ctx.workspaceId), eq(emailCampaigns.id, data.campaignId)))
        .limit(1)
        .for("update");
      if (!locked) throw new Abort(fail("NOT_FOUND"));
      if (locked.status !== "draft") {
        throw new Abort(fail("DUPLICATE", { reason: "already_launched" }, "Cette Campagne a déjà été lancée."));
      }
      const campaign = await loadCampaignRow(tx, ctx.workspaceId, data.campaignId);
      if (!campaign) throw new Abort(fail("NOT_FOUND"));

      const settings = await loadEmailSettingsRow(ctx.workspaceId);
      const issues = launchIssues(campaign, settings);
      if (readEmailEnv().effectiveMode !== "simulated" && !process.env.EMAIL_FROM_ADDRESS) {
        issues.push("Le domaine d'envoi n'est pas configuré.");
      }
      if (issues.length > 0) {
        throw new Abort(
          fail("VALIDATION", { reason: "launch_blocked", issues }, "La Campagne ne peut pas encore être envoyée."),
        );
      }
      const candidates = await candidateCondition(ctx, campaign);
      if (!candidates.success) throw new Abort(candidates);

      const reason = exclusionReasonSql();
      const inserted = await tx.execute<{ status: string; skip_reason: string | null }>(sql`
        insert into ${emailMessages} (workspace_id, campaign_id, contact_id, kind, status, dedupe_key, skip_reason, next_attempt_at)
        select ${contacts.workspaceId}, ${data.campaignId}::uuid, ${contacts.id}, 'campaign',
          case when ${reason} is null then 'queued' else 'excluded' end,
          'campaign:' || ${data.campaignId}::text || ':' || ${contacts.id}::text,
          ${reason},
          case when ${reason} is null then now() else null end
        from ${contacts}
        where ${candidates.data.where}
        on conflict (workspace_id, dedupe_key) do nothing
        returning status, skip_reason`);

      const excludedCounts: Record<string, number> = {
        unknown_consent: 0,
        unsubscribed: 0,
        unreachable: 0,
        invalid_email: 0,
      };
      let queued = 0;
      for (const row of inserted.rows) {
        if (row.status === "queued") queued += 1;
        else if (row.skip_reason) excludedCounts[row.skip_reason] = (excludedCounts[row.skip_reason] ?? 0) + 1;
      }
      if (queued === 0) {
        throw new Abort(
          fail(
            "VALIDATION",
            { reason: "no_recipients", currentCount: 0 },
            "Aucun destinataire éligible : envoi impossible.",
          ),
        );
      }
      if (queued !== data.expectedRecipientCount) {
        throw new Abort(
          fail(
            "VALIDATION",
            { reason: "count_changed", currentCount: queued },
            "Le nombre de destinataires a changé : relisez le récapitulatif avant d'envoyer.",
          ),
        );
      }

      const brand = await loadBrandSnapshot(tx, ctx.workspaceId);
      await tx
        .update(emailCampaigns)
        .set({
          status: "sending",
          launchedAt: sql`now()`,
          launchedBy: ctx.userId,
          recipientCount: queued,
          excludedCounts,
          targetLabel: candidates.data.label,
          brandSnapshot: brand,
          updatedAt: new Date(),
        })
        .where(and(eq(emailCampaigns.workspaceId, ctx.workspaceId), eq(emailCampaigns.id, data.campaignId)));
      return {
        campaignId: data.campaignId,
        recipientCount: queued,
        excludedCounts,
        targetLabel: candidates.data.label,
      };
    });
    log("info", "email.campaign.launched", {
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      campaignId: result.campaignId,
      recipientCount: result.recipientCount,
    });
    return ok(result);
  } catch (e) {
    if (e instanceof Abort) return e.result;
    log("error", "email.campaign.launch_failed", { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

export type BrandSnapshot = { displayName: string; color: string; logoUpdatedAt: string | null };

export async function loadBrandSnapshot(tx: Pick<typeof db, "select">, workspaceId: string): Promise<BrandSnapshot> {
  const [row] = await tx
    .select({
      displayName: brandProfiles.displayName,
      color: brandProfiles.color,
      logoUpdatedAt: brandProfiles.logoUpdatedAt,
    })
    .from(brandProfiles)
    .where(eq(brandProfiles.workspaceId, workspaceId))
    .limit(1);
  if (row)
    return { displayName: row.displayName, color: row.color, logoUpdatedAt: row.logoUpdatedAt?.toISOString() ?? null };
  const [org] = await tx
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, workspaceId))
    .limit(1);
  return { displayName: (org?.name ?? "").trim().slice(0, 80) || "Mon espace", color: "bleu", logoUpdatedAt: null };
}

/** Annulation (admin) : les messages en attente sont annulés, ceux déjà en vol aboutissent. Idempotente. */
export async function cancelCampaign(
  ctx: WorkspaceContext,
  campaignId: string,
): Promise<Result<{ cancelledMessages: number }>> {
  try {
    const result = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ status: emailCampaigns.status })
        .from(emailCampaigns)
        .where(and(eq(emailCampaigns.workspaceId, ctx.workspaceId), eq(emailCampaigns.id, campaignId)))
        .limit(1)
        .for("update");
      if (!row) return fail("NOT_FOUND");
      if (row.status === "cancelled") return ok({ cancelledMessages: 0 });
      if (row.status !== "sending" && row.status !== "scheduled") {
        return fail(
          "VALIDATION",
          { reason: "not_cancellable" },
          "Seule une Campagne en cours d'envoi peut être annulée.",
        );
      }
      const cancelled = await tx
        .update(emailMessages)
        .set({ status: "cancelled", skipReason: "campaign_cancelled", lockedAt: null })
        .where(
          and(
            eq(emailMessages.workspaceId, ctx.workspaceId),
            eq(emailMessages.campaignId, campaignId),
            eq(emailMessages.status, "queued"),
          ),
        )
        .returning({ id: emailMessages.id });
      await tx
        .update(emailCampaigns)
        .set({ status: "cancelled", cancelledAt: sql`now()`, updatedAt: new Date() })
        .where(and(eq(emailCampaigns.workspaceId, ctx.workspaceId), eq(emailCampaigns.id, campaignId)));
      return ok({ cancelledMessages: cancelled.length });
    });
    if (result.success) {
      log("info", "email.campaign.cancelled", { workspaceId: ctx.workspaceId, userId: ctx.userId, campaignId });
    }
    return result;
  } catch (e) {
    log("error", "email.campaign.cancel_failed", { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

/**
 * « Relancer l'envoi » (admin) : rend immédiatement échus les messages en attente d'une Campagne en cours d'envoi, sans attendre
 * l'attente de reprise (2 puis 10 min) ni la prochaine exécution planifiée (tâche planifiée Coolify toutes les 5 min, ADR 010 §5).
 * Le plafond de 3 tentatives, les plafonds jour/mois et la revérification de l'éligibilité restent appliqués à l'envoi.
 */
export async function relaunchDispatch(
  ctx: WorkspaceContext,
  campaignId: string,
): Promise<Result<{ pending: number }>> {
  try {
    return await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ status: emailCampaigns.status })
        .from(emailCampaigns)
        .where(and(eq(emailCampaigns.workspaceId, ctx.workspaceId), eq(emailCampaigns.id, campaignId)))
        .limit(1)
        .for("update");
      if (!row) return fail("NOT_FOUND");
      if (row.status !== "sending") {
        return fail(
          "VALIDATION",
          { reason: "not_retryable" },
          "Seule une Campagne en cours d'envoi peut être relancée.",
        );
      }
      const due = await tx
        .update(emailMessages)
        .set({ nextAttemptAt: sql`now()` })
        .where(
          and(
            eq(emailMessages.workspaceId, ctx.workspaceId),
            eq(emailMessages.campaignId, campaignId),
            eq(emailMessages.kind, "campaign"),
            eq(emailMessages.status, "queued"),
          ),
        )
        .returning({ id: emailMessages.id });
      return ok({ pending: due.length });
    });
  } catch (e) {
    log("error", "email.campaign.relaunch_error", { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

/**
 * « Renvoyer les échecs » (admin) : `failed` -> `queued` (tentatives remises à zéro, NOUVELLE clé de lot : les messages
 * déjà servis ne sont jamais touchés). La Campagne repasse `sending`.
 */
export async function retryFailedMessages(
  ctx: WorkspaceContext,
  campaignId: string,
): Promise<Result<{ requeued: number }>> {
  try {
    const result = await db.transaction(async (tx) => {
      const [row] = await tx
        .select({ status: emailCampaigns.status })
        .from(emailCampaigns)
        .where(and(eq(emailCampaigns.workspaceId, ctx.workspaceId), eq(emailCampaigns.id, campaignId)))
        .limit(1)
        .for("update");
      if (!row) return fail("NOT_FOUND");
      if (row.status !== "sending" && row.status !== "sent") {
        return fail(
          "VALIDATION",
          { reason: "not_retryable" },
          "Seule une Campagne envoyée ou en cours peut être relancée.",
        );
      }
      const requeued = await tx
        .update(emailMessages)
        .set({
          status: "queued",
          attempts: 0,
          nextAttemptAt: sql`now()`,
          lastErrorCode: null,
          failedAt: null,
          lockedAt: null,
          dispatchBatchId: null,
        })
        .where(
          and(
            eq(emailMessages.workspaceId, ctx.workspaceId),
            eq(emailMessages.campaignId, campaignId),
            eq(emailMessages.kind, "campaign"),
            eq(emailMessages.status, "failed"),
          ),
        )
        .returning({ id: emailMessages.id });
      if (requeued.length > 0 && row.status === "sent") {
        await tx
          .update(emailCampaigns)
          .set({ status: "sending", completedAt: null, updatedAt: new Date() })
          .where(and(eq(emailCampaigns.workspaceId, ctx.workspaceId), eq(emailCampaigns.id, campaignId)));
      }
      return ok({ requeued: requeued.length });
    });
    if (result.success) {
      log("info", "email.campaign.retry_failed", {
        workspaceId: ctx.workspaceId,
        userId: ctx.userId,
        campaignId,
        requeued: result.data.requeued,
      });
    }
    return result;
  } catch (e) {
    log("error", "email.campaign.retry_error", { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

/* -------------------------------------------------------------------------- */
/* Messages d'une Campagne (page de suivi)                                    */
/* -------------------------------------------------------------------------- */

export type CampaignMessageItem = {
  id: string;
  status: EmailMessageStatus;
  skipReason: string | null;
  lastErrorCode: string | null;
  attempts: number;
  transport: string | null;
  sentAt: string | null;
  contact: { id: string; firstName: string | null; lastName: string | null; email: string } | null;
};

export async function listCampaignMessages(
  ctx: WorkspaceContext,
  data: { campaignId: string; status?: EmailMessageStatus; page: number },
): Promise<
  Result<{ items: CampaignMessageItem[]; page: number; pageSize: number; total: number; totalPages: number }>
> {
  try {
    const campaign = await loadCampaignRow(db, ctx.workspaceId, data.campaignId);
    if (!campaign) return fail("NOT_FOUND");
    const where = and(
      eq(emailMessages.workspaceId, ctx.workspaceId),
      eq(emailMessages.campaignId, data.campaignId),
      eq(emailMessages.kind, "campaign"),
      data.status ? eq(emailMessages.status, data.status) : undefined,
    );
    const [totalRow] = await db.select({ total: sql<number>`count(*)::int` }).from(emailMessages).where(where);
    const total = totalRow?.total ?? 0;
    const totalPages = Math.max(1, Math.ceil(total / EMAIL_PAGE_SIZE));
    const page = Math.min(data.page, totalPages);
    const rows = await db
      .select({
        id: emailMessages.id,
        status: emailMessages.status,
        skipReason: emailMessages.skipReason,
        lastErrorCode: emailMessages.lastErrorCode,
        attempts: emailMessages.attempts,
        transport: emailMessages.transport,
        sentAt: emailMessages.sentAt,
        contactId: contacts.id,
        firstName: contacts.firstName,
        lastName: contacts.lastName,
        email: contacts.email,
      })
      .from(emailMessages)
      .leftJoin(
        contacts,
        and(eq(contacts.workspaceId, emailMessages.workspaceId), eq(contacts.id, emailMessages.contactId)),
      )
      .where(where)
      .orderBy(asc(contacts.lastName), asc(contacts.email), asc(emailMessages.id))
      .limit(EMAIL_PAGE_SIZE)
      .offset((page - 1) * EMAIL_PAGE_SIZE);
    return ok({
      items: rows.map((row) => ({
        id: row.id,
        status: row.status as EmailMessageStatus,
        skipReason: row.skipReason,
        lastErrorCode: row.lastErrorCode,
        attempts: row.attempts,
        transport: row.transport,
        sentAt: row.sentAt?.toISOString() ?? null,
        contact: row.contactId
          ? { id: row.contactId, firstName: row.firstName, lastName: row.lastName, email: row.email ?? "" }
          : null,
      })),
      page,
      pageSize: EMAIL_PAGE_SIZE,
      total,
      totalPages,
    });
  } catch (e) {
    log("error", "email.campaign.messages_failed", { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

/** Message simulé consultable (« voir le message ») : seule lecture de `rendered`, scopée au workspace et à la Campagne. */
export async function getSimulatedMessage(
  ctx: WorkspaceContext,
  data: { campaignId: string; messageId: string },
): Promise<Result<{ subject: string; html: string; text: string; headers: Record<string, string> }>> {
  const [row] = await db
    .select({ rendered: emailMessages.rendered })
    .from(emailMessages)
    .where(
      and(
        eq(emailMessages.workspaceId, ctx.workspaceId),
        eq(emailMessages.campaignId, data.campaignId),
        eq(emailMessages.id, data.messageId),
      ),
    )
    .limit(1);
  const rendered = row?.rendered as {
    subject?: string;
    html?: string;
    text?: string;
    headers?: Record<string, string>;
  } | null;
  if (!rendered?.html) return fail("NOT_FOUND");
  return ok({
    subject: rendered.subject ?? "",
    html: rendered.html,
    text: rendered.text ?? "",
    headers: rendered.headers ?? {},
  });
}
