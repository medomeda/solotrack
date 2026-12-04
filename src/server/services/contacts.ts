import { and, asc, count, desc, eq, inArray, ne } from "drizzle-orm";

import { type AcquisitionChannel, CONSENT_WITHDRAWN_REASONS, CONTACT_TYPES, type ContactType } from "@/db/constants";
import { contacts, contactTags, interactions, pipelineStages, sources, tags } from "@/db/schema";
import { normalizeCampaign, toAcquisitionChannel } from "@/lib/channel";
import { db } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db-errors";
import { log } from "@/lib/logger";
import { resolveMarketingState } from "@/lib/marketing-eligibility";
import { fail, ok, type Result } from "@/lib/result";
import type { ContactListQuery } from "@/server/schemas/contact-filters";
import { CONTACTS_PAGE_SIZE, type ContactPatchData, type CreateContactData } from "@/server/schemas/contacts";
import type { ContactApiData } from "@/server/schemas/contacts-api";
import { KANBAN_COLUMN_LIMIT } from "@/server/schemas/pipeline-stages";
import { recordConsentInTx } from "@/server/services/consent";
import { buildContactFilterCondition, buildContactOrderBy } from "@/server/services/contact-filters";
import type {
  ContactDetail,
  ContactListItem,
  ContactListPage,
  KanbanColumn,
  KanbanContact,
  TagOption,
} from "@/server/services/contact-types";
import { enrollOnTagLinkedInTx } from "@/server/services/sequence-enrollment";
import { listStageOptions } from "@/server/services/workspace-catalog";
import type { WorkspaceContext } from "@/server/services/workspace-context";

/** Narrowing du type stocké en texte (le CHECK de la base garantit la valeur). */
function toContactType(value: string): ContactType {
  return CONTACT_TYPES.find((type) => type === value) ?? "prospect";
}

/** Journal d'une erreur inattendue : nom de l'erreur uniquement, aucune donnée personnelle. */
function logFailure(event: string, ctx: { workspaceId: string; userId: string | null }, error: unknown): void {
  log("error", event, {
    workspaceId: ctx.workspaceId,
    ...(ctx.userId ? { userId: ctx.userId } : {}),
    errorName: error instanceof Error ? error.name : "unknown",
  });
}

async function findContactIdByEmail(
  ctx: WorkspaceContext,
  email: string,
  excludeId?: string,
): Promise<string | undefined> {
  const [row] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(
      and(
        eq(contacts.workspaceId, ctx.workspaceId),
        eq(contacts.email, email),
        excludeId ? ne(contacts.id, excludeId) : undefined,
      ),
    )
    .limit(1);
  return row?.id;
}

async function duplicateResult(ctx: WorkspaceContext, email: string, excludeId?: string): Promise<Result<never>> {
  const existingContactId = await findContactIdByEmail(ctx, email, excludeId);
  return existingContactId ? fail("DUPLICATE", { existingContactId }) : fail("INTERNAL");
}

async function listContactTags(ctx: WorkspaceContext, contactId: string): Promise<TagOption[]> {
  const byContact = await listTagsForContacts(ctx, [contactId]);
  return byContact.get(contactId) ?? [];
}

/* -------------------------------------------------------------------------- */
/* Lectures                                                                   */
/* -------------------------------------------------------------------------- */

/** Liste filtrée, triée et paginée. `query.page` hors limites est ramenée dans [1, totalPages]. */
export async function listContacts(ctx: WorkspaceContext, query: ContactListQuery): Promise<ContactListPage> {
  const where = buildContactFilterCondition(ctx, query);
  const page = query.page;
  const [totalRow] = await db.select({ total: count() }).from(contacts).where(where);
  const total = totalRow?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / CONTACTS_PAGE_SIZE));
  const requested = Number.isInteger(page) && page >= 1 ? page : 1;
  const currentPage = Math.min(requested, totalPages);

  const rows = await db
    .select({
      id: contacts.id,
      email: contacts.email,
      firstName: contacts.firstName,
      lastName: contacts.lastName,
      type: contacts.type,
      sourceName: sources.name,
      stageName: pipelineStages.name,
      stageColor: pipelineStages.color,
      createdAt: contacts.createdAt,
    })
    .from(contacts)
    .leftJoin(
      pipelineStages,
      and(eq(pipelineStages.workspaceId, contacts.workspaceId), eq(pipelineStages.id, contacts.pipelineStageId)),
    )
    .leftJoin(sources, and(eq(sources.workspaceId, contacts.workspaceId), eq(sources.id, contacts.sourceId)))
    .where(where)
    .orderBy(...buildContactOrderBy(query))
    .limit(CONTACTS_PAGE_SIZE)
    .offset((currentPage - 1) * CONTACTS_PAGE_SIZE);

  // Étiquettes de toute la page en une seule requête (pas de N+1)
  const tagsByContact = await listTagsForContacts(
    ctx,
    rows.map((row) => row.id),
  );

  const items: ContactListItem[] = rows.map((row) => ({
    ...row,
    type: toContactType(row.type),
    tags: tagsByContact.get(row.id) ?? [],
  }));

  return { items, page: currentPage, pageSize: CONTACTS_PAGE_SIZE, total, totalPages };
}

/** Charge les étiquettes de plusieurs contacts en une requête (jamais de N+1). */
export async function listTagsForContacts(
  ctx: WorkspaceContext,
  contactIds: string[],
): Promise<Map<string, TagOption[]>> {
  const byContact = new Map<string, TagOption[]>();
  if (contactIds.length === 0) return byContact;

  const rows = await db
    .select({ contactId: contactTags.contactId, id: tags.id, name: tags.name, color: tags.color })
    .from(contactTags)
    .innerJoin(tags, and(eq(tags.workspaceId, contactTags.workspaceId), eq(tags.id, contactTags.tagId)))
    .where(and(eq(contactTags.workspaceId, ctx.workspaceId), inArray(contactTags.contactId, contactIds)))
    .orderBy(asc(tags.name), asc(tags.id));
  for (const { contactId, ...tag } of rows) {
    const list = byContact.get(contactId) ?? [];
    list.push(tag);
    byContact.set(contactId, list);
  }
  return byContact;
}

/**
 * Parcours commercial : une colonne par étape, dans l'ordre configuré.
 * Le total vient d'un comptage exact ; seules les 100 cartes les plus récentes sont rendues (décision du 27/10/2026).
 */
export async function listKanban(ctx: WorkspaceContext): Promise<KanbanColumn[]> {
  const stages = await listStageOptions(ctx);
  if (stages.length === 0) return [];

  const countRows = await db
    .select({ stageId: contacts.pipelineStageId, total: count() })
    .from(contacts)
    .where(eq(contacts.workspaceId, ctx.workspaceId))
    .groupBy(contacts.pipelineStageId);

  const rowsByStage = await Promise.all(
    stages.map((stage) =>
      db
        .select({
          id: contacts.id,
          firstName: contacts.firstName,
          lastName: contacts.lastName,
          email: contacts.email,
          sourceName: sources.name,
        })
        .from(contacts)
        .leftJoin(sources, and(eq(sources.workspaceId, contacts.workspaceId), eq(sources.id, contacts.sourceId)))
        .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.pipelineStageId, stage.id)))
        .orderBy(desc(contacts.createdAt), desc(contacts.id))
        .limit(KANBAN_COLUMN_LIMIT),
    ),
  );

  const tagsByContact = await listTagsForContacts(
    ctx,
    rowsByStage.flat().map((row) => row.id),
  );
  const totals = new Map(countRows.map((row) => [row.stageId, row.total]));

  return stages.map((stage, index) => ({
    stage,
    total: totals.get(stage.id) ?? 0,
    contacts: rowsByStage[index].map((row): KanbanContact => ({ ...row, tags: tagsByContact.get(row.id) ?? [] })),
  }));
}

export async function getContact(ctx: WorkspaceContext, id: string): Promise<ContactDetail | null> {
  const [row] = await db
    .select({
      id: contacts.id,
      email: contacts.email,
      firstName: contacts.firstName,
      lastName: contacts.lastName,
      phone: contacts.phone,
      type: contacts.type,
      leadScore: contacts.leadScore,
      notes: contacts.notes,
      sourceName: sources.name,
      pipelineStageId: contacts.pipelineStageId,
      stageName: pipelineStages.name,
      createdAt: contacts.createdAt,
      updatedAt: contacts.updatedAt,
      acquisitionChannel: contacts.acquisitionChannel,
      acquisitionCampaign: contacts.acquisitionCampaign,
      isAcquisitionDeclared: contacts.isAcquisitionDeclared,
      consentStatus: contacts.consentStatus,
      consentAt: contacts.consentAt,
      consentSource: contacts.consentSource,
      consentTextVersion: contacts.consentTextVersion,
      consentWithdrawnAt: contacts.consentWithdrawnAt,
      consentWithdrawnReason: contacts.consentWithdrawnReason,
      unreachableAt: contacts.unreachableAt,
    })
    .from(contacts)
    .leftJoin(
      pipelineStages,
      and(eq(pipelineStages.workspaceId, contacts.workspaceId), eq(pipelineStages.id, contacts.pipelineStageId)),
    )
    .leftJoin(sources, and(eq(sources.workspaceId, contacts.workspaceId), eq(sources.id, contacts.sourceId)))
    .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, id)))
    .limit(1);
  if (!row) return null;

  const {
    acquisitionChannel,
    acquisitionCampaign,
    isAcquisitionDeclared,
    consentStatus,
    consentAt,
    consentSource,
    consentTextVersion,
    consentWithdrawnAt,
    consentWithdrawnReason,
    unreachableAt,
    ...detail
  } = row;
  const channel = toAcquisitionChannel(acquisitionChannel);
  return {
    ...detail,
    consent: {
      state: resolveMarketingState({ consentStatus, unreachableAt }),
      consentAt,
      source: consentSource,
      textVersion: consentTextVersion,
      withdrawnAt: consentWithdrawnAt,
      withdrawnReason: CONSENT_WITHDRAWN_REASONS.find((reason) => reason === consentWithdrawnReason) ?? null,
      unreachableAt,
    },
    type: toContactType(row.type),
    acquisition: channel ? { channel, campaign: acquisitionCampaign, isDeclared: isAcquisitionDeclared } : null,
    tags: await listContactTags(ctx, id),
  };
}

/* -------------------------------------------------------------------------- */
/* Écritures                                                                  */
/* -------------------------------------------------------------------------- */

export async function createContact(ctx: WorkspaceContext, data: CreateContactData): Promise<Result<{ id: string }>> {
  try {
    const stageRows = await db
      .select({ id: pipelineStages.id })
      .from(pipelineStages)
      .where(eq(pipelineStages.workspaceId, ctx.workspaceId));
    if (stageRows.length === 0) return fail("NO_STAGE");
    if (!stageRows.some((stage) => stage.id === data.pipelineStageId)) return fail("NOT_FOUND");

    const [source] = await db
      .select({ id: sources.id })
      .from(sources)
      .where(and(eq(sources.workspaceId, ctx.workspaceId), eq(sources.type, "manual_entry")))
      .orderBy(asc(sources.createdAt), asc(sources.id))
      .limit(1);

    const created = await db.transaction(async (tx) => {
      const [contact] = await tx
        .insert(contacts)
        .values({
          workspaceId: ctx.workspaceId,
          email: data.email,
          firstName: data.firstName,
          lastName: data.lastName,
          phone: data.phone,
          type: data.type,
          pipelineStageId: data.pipelineStageId,
          sourceId: source?.id ?? null,
        })
        .returning({ id: contacts.id });
      if (!contact) throw new Error("insert_returned_nothing");

      await tx.insert(interactions).values({
        workspaceId: ctx.workspaceId,
        contactId: contact.id,
        type: "contact_created",
        metadata: { origin: "manual" },
        createdBy: ctx.userId,
      });
      return contact;
    });
    return ok({ id: created.id });
  } catch (e) {
    if (isUniqueViolation(e)) {
      try {
        return await duplicateResult(ctx, data.email);
      } catch (lookupError) {
        logFailure("contact.create_failed", ctx, lookupError);
        return fail("INTERNAL");
      }
    }
    logFailure("contact.create_failed", ctx, e);
    return fail("INTERNAL");
  }
}

export async function updateContact(
  ctx: WorkspaceContext,
  id: string,
  patch: ContactPatchData,
): Promise<Result<ContactDetail>> {
  try {
    const [existing] = await db
      .select({ id: contacts.id, email: contacts.email })
      .from(contacts)
      .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, id)))
      .limit(1);
    if (!existing) return fail("NOT_FOUND");

    if (patch.email !== undefined) {
      const existingContactId = await findContactIdByEmail(ctx, patch.email, id);
      if (existingContactId) return fail("DUPLICATE", { existingContactId });
    }

    // Uniquement les champs présents du patch (l'origine n'est jamais modifiable)
    const changes: Partial<typeof contacts.$inferInsert> = {};
    if (patch.email !== undefined) {
      changes.email = patch.email;
      // Nouvelle adresse = nouvelle chance de joignabilité (ADR 008 §3) ; le consentement n'est pas touché
      if (patch.email !== existing.email) changes.unreachableAt = null;
    }
    if (patch.firstName !== undefined) changes.firstName = patch.firstName;
    if (patch.lastName !== undefined) changes.lastName = patch.lastName;
    if (patch.phone !== undefined) changes.phone = patch.phone;
    if (patch.type !== undefined) changes.type = patch.type;
    if (patch.leadScore !== undefined) changes.leadScore = patch.leadScore;

    if (Object.keys(changes).length > 0) {
      try {
        await db
          .update(contacts)
          .set(changes)
          .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, id)));
      } catch (e) {
        // Course : l'e-mail a été pris entre la vérification et l'écriture
        if (isUniqueViolation(e) && patch.email !== undefined) return await duplicateResult(ctx, patch.email, id);
        throw e;
      }
    }

    const detail = await getContact(ctx, id);
    return detail ? ok(detail) : fail("NOT_FOUND");
  } catch (e) {
    logFailure("contact.update_failed", ctx, e);
    return fail("INTERNAL");
  }
}

export async function updateContactNotes(
  ctx: WorkspaceContext,
  id: string,
  notes: string | null,
): Promise<Result<{ savedAt: string }>> {
  try {
    const savedAt = new Date();
    const rows = await db
      .update(contacts)
      .set({ notes, updatedAt: savedAt })
      .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, id)))
      .returning({ id: contacts.id });
    if (rows.length === 0) return fail("NOT_FOUND");
    return ok({ savedAt: savedAt.toISOString() });
  } catch (e) {
    logFailure("contact.notes_failed", ctx, e);
    return fail("INTERNAL");
  }
}

export async function changeContactStage(
  ctx: WorkspaceContext,
  id: string,
  pipelineStageId: string,
): Promise<Result<{ pipelineStageId: string; stageName: string }>> {
  try {
    return await db.transaction(async (tx) => {
      // Verrou sur la ligne : deux changements simultanés produisent deux Activités cohérentes
      const [contact] = await tx
        .select({ id: contacts.id, pipelineStageId: contacts.pipelineStageId })
        .from(contacts)
        .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, id)))
        .limit(1)
        .for("update");
      if (!contact) return fail("NOT_FOUND");

      const [target] = await tx
        .select({ id: pipelineStages.id, name: pipelineStages.name })
        .from(pipelineStages)
        .where(and(eq(pipelineStages.workspaceId, ctx.workspaceId), eq(pipelineStages.id, pipelineStageId)))
        .limit(1);
      if (!target) return fail("NOT_FOUND");

      if (contact.pipelineStageId === target.id) {
        return ok({ pipelineStageId: target.id, stageName: target.name });
      }

      let fromStageName: string | null = null;
      if (contact.pipelineStageId) {
        const [from] = await tx
          .select({ name: pipelineStages.name })
          .from(pipelineStages)
          .where(and(eq(pipelineStages.workspaceId, ctx.workspaceId), eq(pipelineStages.id, contact.pipelineStageId)))
          .limit(1);
        fromStageName = from?.name ?? null;
      }

      await tx
        .update(contacts)
        .set({ pipelineStageId: target.id })
        .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, id)));
      await tx.insert(interactions).values({
        workspaceId: ctx.workspaceId,
        contactId: id,
        type: "stage_changed",
        metadata: {
          fromStageId: contact.pipelineStageId,
          toStageId: target.id,
          fromStageName,
          toStageName: target.name,
        },
        createdBy: ctx.userId,
      });
      return ok({ pipelineStageId: target.id, stageName: target.name });
    });
  } catch (e) {
    logFailure("contact.stage_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/** Nom de l'étiquette si le contact ET l'étiquette appartiennent au workspace, sinon `null`. */
async function contactAndTagName(
  tx: Pick<typeof db, "select">,
  ctx: WorkspaceContext,
  contactId: string,
  tagId: string,
): Promise<string | null> {
  const [contact] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, contactId)))
    .limit(1);
  if (!contact) return null;
  const [tag] = await tx
    .select({ name: tags.name })
    .from(tags)
    .where(and(eq(tags.workspaceId, ctx.workspaceId), eq(tags.id, tagId)))
    .limit(1);
  return tag?.name ?? null;
}

/**
 * Ajoute l'étiquette ; une Activité `tag_added` n'est écrite que si la liaison n'existait pas (même transaction).
 * Liaison NOUVELLE : inscription aux Séquences actives déclenchées par cette Étiquette (ADR 009 §2, même transaction) ;
 * `enrolled` > 0 : l'appelant lance la file (`after()`) pour un premier e-mail immédiat.
 */
export async function addTagToContact(
  ctx: WorkspaceContext,
  contactId: string,
  tagId: string,
): Promise<Result<{ tags: TagOption[]; enrolled: number }>> {
  try {
    let enrolled = 0;
    const found = await db.transaction(async (tx) => {
      const tagName = await contactAndTagName(tx, ctx, contactId, tagId);
      if (tagName === null) return false;
      const inserted = await tx
        .insert(contactTags)
        .values({ workspaceId: ctx.workspaceId, contactId, tagId })
        .onConflictDoNothing()
        .returning({ tagId: contactTags.tagId });
      if (inserted.length > 0) {
        await tx.insert(interactions).values({
          workspaceId: ctx.workspaceId,
          contactId,
          type: "tag_added",
          metadata: { tagId, tagName },
          createdBy: ctx.userId,
        });
        ({ enrolled } = await enrollOnTagLinkedInTx(tx, ctx.workspaceId, tagId, [contactId]));
      }
      return true;
    });
    if (!found) return fail("NOT_FOUND");
    return ok({ tags: await listContactTags(ctx, contactId), enrolled });
  } catch (e) {
    logFailure("contact.tag_add_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/** Retire l'étiquette ; une Activité `tag_removed` n'est écrite que si la liaison existait (même transaction). */
export async function removeTagFromContact(
  ctx: WorkspaceContext,
  contactId: string,
  tagId: string,
): Promise<Result<{ tags: TagOption[] }>> {
  try {
    const found = await db.transaction(async (tx) => {
      const tagName = await contactAndTagName(tx, ctx, contactId, tagId);
      if (tagName === null) return false;
      const removed = await tx
        .delete(contactTags)
        .where(
          and(
            eq(contactTags.workspaceId, ctx.workspaceId),
            eq(contactTags.contactId, contactId),
            eq(contactTags.tagId, tagId),
          ),
        )
        .returning({ tagId: contactTags.tagId });
      if (removed.length > 0) {
        await tx.insert(interactions).values({
          workspaceId: ctx.workspaceId,
          contactId,
          type: "tag_removed",
          metadata: { tagId, tagName },
          createdBy: ctx.userId,
        });
      }
      return true;
    });
    if (!found) return fail("NOT_FOUND");
    return ok({ tags: await listContactTags(ctx, contactId) });
  } catch (e) {
    logFailure("contact.tag_remove_failed", ctx, e);
    return fail("INTERNAL");
  }
}

export async function deleteContact(ctx: WorkspaceContext, id: string): Promise<Result<{ id: string }>> {
  try {
    const rows = await db
      .delete(contacts)
      .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, id)))
      .returning({ id: contacts.id });
    if (rows.length === 0) return fail("NOT_FOUND");
    log("info", "contact.deleted", { workspaceId: ctx.workspaceId, contactId: id, userId: ctx.userId });
    return ok({ id });
  } catch (e) {
    logFailure("contact.delete_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/* -------------------------------------------------------------------------- */
/* Upsert par e-mail (POST /api/contacts, pages publiques des lead magnets)   */
/* -------------------------------------------------------------------------- */

/**
 * Contexte d'écriture d'un contact (ADR 004 §7). `WorkspaceContext` lui est assignable : `POST /api/contacts` et
 * l'import n'en sont pas affectés. `userId: null` = acteur système (`created_by` nul) : il n'est construit que par
 * `resolvePublishedQuiz` (`server/services/public-quiz.ts`), qui lit le workspace dans la ligne du quiz publié.
 */
export type ContactWriteContext = { workspaceId: string; userId: string | null };

/** Origine tracée dans `contact_created.metadata` à la création. */
export type ContactCreatedOrigin = { origin: "api" } | { origin: "quiz"; quizId: string };

/**
 * Premier contact (ADR 007) : canal du passage qui CRÉE le contact. Réservé aux modules de capture côté serveur
 * (jamais dans `ContactApiData` : `POST /api/contacts` et l'import ne peuvent pas le fournir). Lu seulement à la création.
 */
export type ContactAcquisition = { channel: AcquisitionChannel; campaign: string | null; isDeclared: boolean };

/** Transaction Drizzle (argument du rappel de `db.transaction`). */
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

type UpsertResult = Result<{ id: string; created: boolean }>;

async function findContactIdByEmailIn(
  tx: DbTransaction,
  ctx: ContactWriteContext,
  email: string,
): Promise<string | undefined> {
  const [row] = await tx
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.email, email)))
    .limit(1);
  return row?.id;
}

/**
 * Consentement explicite accompagnant un upsert (ADR 008 §3) : `method` et version du texte tracées ; `gated` = porte du
 * texte d'un quiz fermée (preuve écrite, statut inchangé). Sans `consentAt` ET `consentSource`, aucun consentement.
 */
export type ConsentOptions = { method: "quiz" | "api"; textVersion?: number | null; gated?: boolean };

const DEFAULT_CONSENT_OPTIONS: ConsentOptions = { method: "api" };

/** Consentement explicite de l'upsert, par le seul chemin d'écriture (`recordConsentInTx`) ; jamais sans date NI source. */
async function recordUpsertConsent(
  tx: DbTransaction,
  ctx: ContactWriteContext,
  contactId: string,
  data: ContactApiData,
  options: ConsentOptions,
): Promise<void> {
  if (!data.consentAt || !data.consentSource) return;
  const outcome = await recordConsentInTx(tx, ctx, contactId, {
    method: options.method,
    at: data.consentAt,
    source: data.consentSource,
    textVersion: options.textVersion ?? null,
    gated: options.gated ?? false,
  });
  if (outcome.startsWith("refused")) {
    // Date future ou antérieure à un retrait : le consentement n'est pas enregistré, la capture aboutit quand même
    log("warn", "consent.record_refused", { workspaceId: ctx.workspaceId, outcome });
  }
}

/** Complète uniquement les champs actuellement `null` du contact (ligne verrouillée) ; ne crée aucune Activité de contact. */
async function enrichContactInTx(
  tx: DbTransaction,
  ctx: ContactWriteContext,
  contactId: string,
  data: ContactApiData,
  stageId: string | null,
  consent: ConsentOptions,
): Promise<UpsertResult> {
  const [current] = await tx
    .select({
      firstName: contacts.firstName,
      lastName: contacts.lastName,
      phone: contacts.phone,
      sourceId: contacts.sourceId,
      pipelineStageId: contacts.pipelineStageId,
    })
    .from(contacts)
    .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, contactId)))
    .limit(1)
    .for("update");
  if (!current) return fail("INTERNAL");

  const patch: Partial<typeof contacts.$inferInsert> = {};
  if (current.firstName === null && data.firstName !== null) patch.firstName = data.firstName;
  if (current.lastName === null && data.lastName !== null) patch.lastName = data.lastName;
  if (current.phone === null && data.phone !== null) patch.phone = data.phone;
  if (current.sourceId === null && data.sourceId) patch.sourceId = data.sourceId;
  if (current.pipelineStageId === null && stageId) patch.pipelineStageId = stageId;

  if (Object.keys(patch).length > 0) {
    await tx
      .update(contacts)
      .set(patch)
      .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, contactId)));
  }
  await recordUpsertConsent(tx, ctx, contactId, data, consent);
  return ok({ id: contactId, created: false });
}

/**
 * Cœur de l'upsert par e-mail, DANS la transaction de l'appelant (unique chemin d'écriture, PRD §6) :
 * - références (`sourceId`, `pipelineStageId`) vérifiées dans le workspace du contexte (`NOT_FOUND` sinon) ;
 * - e-mail inconnu : `INSERT … ON CONFLICT (workspace_id, email) DO NOTHING RETURNING` + Activité `contact_created`
 *   (`metadata` = `origin`) ; étape absente = première étape (`position`), `NO_STAGE` s'il n'y en a aucune ;
 * - e-mail existant (ou créé en parallèle) : aucun écrasement, seuls les champs `null` sont complétés, aucune Activité.
 * - consentement : jamais écrit directement ; `consentAt` ET `consentSource` passent par `recordConsentInTx` (ADR 008 §3).
 * Les erreurs techniques sont levées (l'appelant annule sa transaction).
 */
export async function upsertContactInTx(
  tx: DbTransaction,
  ctx: ContactWriteContext,
  data: ContactApiData,
  origin: ContactCreatedOrigin = { origin: "api" },
  acquisition?: ContactAcquisition,
  consent: ConsentOptions = DEFAULT_CONSENT_OPTIONS,
): Promise<UpsertResult> {
  if (data.sourceId) {
    const [source] = await tx
      .select({ id: sources.id })
      .from(sources)
      .where(and(eq(sources.workspaceId, ctx.workspaceId), eq(sources.id, data.sourceId)))
      .limit(1);
    if (!source) return fail("NOT_FOUND");
  }

  let stageId: string | null;
  if (data.pipelineStageId) {
    const [stage] = await tx
      .select({ id: pipelineStages.id })
      .from(pipelineStages)
      .where(and(eq(pipelineStages.workspaceId, ctx.workspaceId), eq(pipelineStages.id, data.pipelineStageId)))
      .limit(1);
    if (!stage) return fail("NOT_FOUND");
    stageId = stage.id;
  } else {
    const [first] = await tx
      .select({ id: pipelineStages.id })
      .from(pipelineStages)
      .where(eq(pipelineStages.workspaceId, ctx.workspaceId))
      .orderBy(asc(pipelineStages.position), asc(pipelineStages.id))
      .limit(1);
    stageId = first?.id ?? null;
  }

  if (!stageId) {
    // Sans étape, on ne peut pas créer ; l'enrichissement d'un contact existant reste possible
    const existingId = await findContactIdByEmailIn(tx, ctx, data.email);
    return existingId ? enrichContactInTx(tx, ctx, existingId, data, null, consent) : fail("NO_STAGE");
  }

  const [created] = await tx
    .insert(contacts)
    .values({
      workspaceId: ctx.workspaceId,
      email: data.email,
      firstName: data.firstName,
      lastName: data.lastName,
      phone: data.phone,
      type: data.type ?? "prospect",
      sourceId: data.sourceId ?? null,
      pipelineStageId: stageId,
      // Canal figé à la création seulement : `enrichContactInTx` ne le touche jamais, le premier gagne
      acquisitionChannel: acquisition?.channel ?? null,
      acquisitionCampaign: acquisition ? normalizeCampaign(acquisition.campaign) : null,
      isAcquisitionDeclared: acquisition?.isDeclared ?? false,
    })
    .onConflictDoNothing({ target: [contacts.workspaceId, contacts.email] })
    .returning({ id: contacts.id });

  if (created) {
    await tx.insert(interactions).values({
      workspaceId: ctx.workspaceId,
      contactId: created.id,
      type: "contact_created",
      metadata: { ...origin },
      createdBy: ctx.userId,
    });
    await recordUpsertConsent(tx, ctx, created.id, data, consent);
    return ok({ id: created.id, created: true });
  }

  // Contact existant, ou créé par un appel concurrent (visible : nouvelle instruction en READ COMMITTED)
  const existingId = await findContactIdByEmailIn(tx, ctx, data.email);
  if (!existingId) throw new Error("upsert_conflict_unresolved");
  return enrichContactInTx(tx, ctx, existingId, data, stageId, consent);
}

/**
 * Upsert par e-mail dans le workspace du contexte (enveloppe de `POST /api/contacts`, comportement inchangé) :
 * une transaction autour de `upsertContactInTx`, Activité `contact_created` d'origine « api » à la création.
 */
export async function upsertContactByEmail(ctx: ContactWriteContext, data: ContactApiData): Promise<UpsertResult> {
  try {
    return await db.transaction((tx) => upsertContactInTx(tx, ctx, data));
  } catch (e) {
    logFailure("contact.upsert_failed", ctx, e);
    return fail("INTERNAL");
  }
}
