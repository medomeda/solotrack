/**
 * Exécuteur de la file d'envoi (ADR 008 §10). Une seule logique, trois déclencheurs : `after()` juste après « Envoyer »,
 * la route `GET /api/cron/email-dispatch` (GitHub Action ou cron), et les tests. Garanties :
 * - lots de 100 au plus, réclamés par `FOR UPDATE SKIP LOCKED` (deux exécutions ne prennent jamais la même ligne) ;
 * - AUCUNE transaction ouverte pendant un appel réseau (réservation, réclamation, résultat : trois courtes transactions) ;
 * - plafonds jour et mois par réservation atomique (`email-usage`), éligibilité relue juste avant le rendu (`skipped`) ;
 * - 3 tentatives (attente 2 puis 10 minutes) ; lot resté `sending` plus de 10 minutes : repris avec le MÊME lot, donc la
 *   même clé d'idempotence (le fournisseur renvoie la première réponse au lieu de réenvoyer) ;
 * - Activité `email_sent` insérée en bloc pour les seules lignes passées de `sending` à `sent` (un rejeu ne duplique pas).
 * Journaux : identifiants et compteurs seulement, jamais d'adresse, d'objet ni de contenu.
 */

import { and, eq, inArray, lt, sql } from "drizzle-orm";

import { EMAIL_BATCH_MAX_SIZE, EMAIL_SEND_MAX_ATTEMPTS } from "@/db/constants";
import { contacts, emailCampaigns, emailMessages, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import { readEmailEnv } from "@/server/email/config";
import { brandLogoUrl, type RenderedEmail, renderCampaignEmail } from "@/server/email/render";
import { type EmailTransport, getEmailTransport, type OutgoingEmail, type SendOutcome } from "@/server/email/transport";
import { signUnsubscribeToken } from "@/server/email/unsubscribe-token";
import { type EmailContent, parseStoredEmailContent } from "@/server/schemas/email-content";
import {
  completeSender,
  effectiveLimits,
  loadEmailSettingsRow,
  type SenderSettings,
} from "@/server/services/email-settings";
import { releaseCapacity, reserveCapacity } from "@/server/services/email-usage";
import { exclusionReasonSql } from "@/server/services/marketing-eligibility";

import { randomUUID } from "node:crypto";

export const STUCK_AFTER_MS = 10 * 60 * 1000;
const RETRY_DELAYS_MS = [2 * 60 * 1000, 10 * 60 * 1000] as const;
const SIMULATED_RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const DEFAULT_DISPATCH_BUDGET_MS = 50_000;

export type DispatchOptions = {
  /** Limite l'exécution à un workspace (appel après « Envoyer »). */
  workspaceId?: string;
  /** Budget de temps de l'exécution (ms). */
  deadlineMs?: number;
  /** Horloge injectable (plafonds, attentes, reprise). */
  now?: () => Date;
  /** Transport injecté (tests) ; sinon celui du mode courant. */
  transport?: EmailTransport;
  batchSize?: number;
};

export type DispatchSummary = {
  sent: number;
  retried: number;
  failed: number;
  skipped: number;
  reclaimed: number;
  batches: number;
  /** Plafond atteint : des messages restent en attente (reprise le jour suivant). */
  isLimited: boolean;
  completedCampaigns: number;
};

type ClaimedRow = {
  id: string;
  campaignId: string;
  contactId: string;
  batchId: string;
  attempts: number;
  email: string;
  firstName: string | null;
  consentSource: string | null;
};

type CampaignData = {
  subject: string;
  previewText: string | null;
  content: EmailContent | null;
  brand: { displayName: string; color: string; logoUpdatedAt: string | null };
};

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Messages `sending` verrouillés depuis trop longtemps : retour en file (même lot), ou `failed` si les tentatives sont épuisées. */
async function reclaimStuck(workspaceId: string | undefined, now: Date): Promise<number> {
  const threshold = new Date(now.getTime() - STUCK_AFTER_MS);
  const stuck = and(
    eq(emailMessages.status, "sending"),
    lt(emailMessages.lockedAt, threshold),
    workspaceId ? eq(emailMessages.workspaceId, workspaceId) : undefined,
  );
  const exhausted = await db
    .update(emailMessages)
    .set({ status: "failed", failedAt: now, lockedAt: null, lastErrorCode: "interrupted" })
    .where(and(stuck, sql`${emailMessages.attempts} >= ${EMAIL_SEND_MAX_ATTEMPTS}`))
    .returning({ id: emailMessages.id });
  const requeued = await db
    .update(emailMessages)
    .set({ status: "queued", lockedAt: null, nextAttemptAt: now })
    .where(and(stuck, sql`${emailMessages.attempts} < ${EMAIL_SEND_MAX_ATTEMPTS}`))
    .returning({ id: emailMessages.id });
  return exhausted.length + requeued.length;
}

async function workspacesWithDueMessages(workspaceId: string | undefined, now: Date): Promise<string[]> {
  const rows = await db.execute<{ workspace_id: string }>(sql`
    select m.workspace_id
    from ${emailMessages} m
    join ${emailCampaigns} c on c.workspace_id = m.workspace_id and c.id = m.campaign_id
    where m.status = 'queued' and m.next_attempt_at <= ${now}::timestamptz and c.status = 'sending'
      ${workspaceId ? sql`and m.workspace_id = ${workspaceId}::uuid` : sql``}
    group by m.workspace_id
    order by min(c.launched_at) asc`);
  return rows.rows.map((row) => row.workspace_id);
}

/**
 * Réclamation d'un lot, UNE transaction (aucun réseau) : sélection `SKIP LOCKED` (lots déjà numérotés d'abord, entiers),
 * passage `sending` avec verrou et numéro de lot, relecture d'éligibilité (non éligible : `skipped` avec motif).
 */
async function claimBatch(
  workspaceId: string,
  granted: number,
  batchSize: number,
  now: Date,
): Promise<{ rows: ClaimedRow[]; claimed: number; skipped: number }> {
  return db.transaction(async (tx) => {
    const picked = await tx.execute<{ id: string; dispatch_batch_id: string | null }>(sql`
      select m.id, m.dispatch_batch_id
      from ${emailMessages} m
      join ${emailCampaigns} c on c.workspace_id = m.workspace_id and c.id = m.campaign_id
      where m.workspace_id = ${workspaceId}::uuid and m.status = 'queued'
        and m.next_attempt_at <= ${now}::timestamptz and c.status = 'sending'
      order by c.launched_at asc, m.dispatch_batch_id asc nulls last, m.id asc
      limit ${batchSize}
      for update of m skip locked`);

    // Lots déjà numérotés (reprise, réessai) : entiers ou pas du tout ; ensuite les lignes neuves
    const groups = new Map<string, string[]>();
    const fresh: string[] = [];
    for (const row of picked.rows) {
      if (row.dispatch_batch_id)
        groups.set(row.dispatch_batch_id, [...(groups.get(row.dispatch_batch_id) ?? []), row.id]);
      else fresh.push(row.id);
    }
    const chosen: string[] = [];
    for (const ids of groups.values()) if (chosen.length + ids.length <= granted) chosen.push(...ids);
    for (const id of fresh) if (chosen.length < granted) chosen.push(id);
    if (chosen.length === 0) return { rows: [], claimed: 0, skipped: 0 };

    const newBatchId = randomUUID();
    const claimedRows = await tx
      .update(emailMessages)
      .set({
        status: "sending",
        lockedAt: now,
        attempts: sql`${emailMessages.attempts} + 1`,
        dispatchBatchId: sql`coalesce(${emailMessages.dispatchBatchId}, ${newBatchId}::uuid)`,
      })
      .where(
        and(
          eq(emailMessages.workspaceId, workspaceId),
          inArray(emailMessages.id, chosen),
          eq(emailMessages.status, "queued"),
        ),
      )
      .returning({
        id: emailMessages.id,
        campaignId: emailMessages.campaignId,
        contactId: emailMessages.contactId,
        batchId: emailMessages.dispatchBatchId,
        attempts: emailMessages.attempts,
      });

    const contactIds = claimedRows.flatMap((row) => (row.contactId ? [row.contactId] : []));
    const reason = exclusionReasonSql();
    const contactRows = await tx
      .select({
        id: contacts.id,
        email: contacts.email,
        firstName: contacts.firstName,
        consentSource: contacts.consentSource,
        reason: sql<string | null>`${reason}`,
      })
      .from(contacts)
      .where(and(eq(contacts.workspaceId, workspaceId), inArray(contacts.id, contactIds)));
    const byId = new Map(contactRows.map((row) => [row.id, row]));

    const rows: ClaimedRow[] = [];
    const skippedByReason = new Map<string, string[]>();
    for (const row of claimedRows) {
      const contact = row.contactId ? byId.get(row.contactId) : undefined;
      // `campaignId` toujours présent ici (jointure sur la Campagne) : garde de typage seulement
      if (!contact || !row.contactId || !row.batchId || !row.campaignId) {
        skippedByReason.set("invalid_email", [...(skippedByReason.get("invalid_email") ?? []), row.id]);
      } else if (contact.reason) {
        skippedByReason.set(contact.reason, [...(skippedByReason.get(contact.reason) ?? []), row.id]);
      } else {
        rows.push({
          id: row.id,
          campaignId: row.campaignId,
          contactId: row.contactId,
          batchId: row.batchId,
          attempts: row.attempts,
          email: contact.email,
          firstName: contact.firstName,
          consentSource: contact.consentSource,
        });
      }
    }
    let skipped = 0;
    for (const [skipReason, ids] of skippedByReason) {
      skipped += ids.length;
      await tx
        .update(emailMessages)
        .set({ status: "skipped", skipReason: skipReason as "unknown_consent", lockedAt: null })
        .where(and(eq(emailMessages.workspaceId, workspaceId), inArray(emailMessages.id, ids)));
    }
    return { rows, claimed: claimedRows.length, skipped };
  });
}

async function loadCampaigns(workspaceId: string, ids: string[]): Promise<Map<string, CampaignData>> {
  const rows = await db
    .select({
      id: emailCampaigns.id,
      subject: emailCampaigns.subject,
      previewText: emailCampaigns.previewText,
      content: emailCampaigns.content,
      brand: emailCampaigns.brandSnapshot,
    })
    .from(emailCampaigns)
    .where(and(eq(emailCampaigns.workspaceId, workspaceId), inArray(emailCampaigns.id, ids)));
  return new Map(
    rows.map((row) => {
      const brand = (row.brand ?? {}) as Partial<CampaignData["brand"]>;
      return [
        row.id,
        {
          subject: row.subject,
          previewText: row.previewText,
          content: parseStoredEmailContent(row.content),
          brand: {
            displayName: brand.displayName ?? "Mon espace",
            color: brand.color ?? "bleu",
            logoUpdatedAt: brand.logoUpdatedAt ?? null,
          },
        },
      ];
    }),
  );
}

type Prepared = { row: ClaimedRow; email: OutgoingEmail | null; rendered: RenderedEmail | null };

async function prepare(
  workspaceId: string,
  row: ClaimedRow,
  campaign: CampaignData | undefined,
  sender: SenderSettings,
  fromAddress: string,
): Promise<Prepared> {
  if (!campaign?.content) return { row, email: null, rendered: null };
  try {
    const token = signUnsubscribeToken({ workspaceId, contactId: row.contactId, messageId: row.id });
    const logoUpdatedAt = campaign.brand.logoUpdatedAt ? new Date(campaign.brand.logoUpdatedAt) : null;
    const rendered = await renderCampaignEmail({
      content: campaign.content,
      subject: campaign.subject,
      previewText: campaign.previewText,
      contact: { firstName: row.firstName },
      sender: { legalName: sender.legalName, legalAddress: sender.legalAddress },
      brand: {
        displayName: campaign.brand.displayName,
        color: campaign.brand.color,
        logoUrl: brandLogoUrl(workspaceId, logoUpdatedAt),
      },
      unsubscribeToken: token,
      consentSource: row.consentSource,
      isTest: false,
    });
    const email: OutgoingEmail = {
      from: `"${sender.senderName}" <${fromAddress}>`,
      to: row.email,
      replyTo: sender.replyToEmail,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      headers: rendered.headers,
    };
    return { row, email, rendered };
  } catch (e) {
    log("error", "email.render_failed", {
      workspaceId,
      messageId: row.id,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return { row, email: null, rendered: null };
  }
}

/** Résultats d'un lot, UNE transaction ; renvoie les compteurs et le nombre d'emplacements à rendre. */
async function persistOutcomes(
  workspaceId: string,
  items: Array<{ prepared: Prepared; outcome: SendOutcome }>,
  campaigns: Map<string, CampaignData>,
  now: Date,
): Promise<{ sent: number; retried: number; failed: number; notAccepted: number }> {
  const counters = { sent: 0, retried: 0, failed: 0, notAccepted: 0 };
  await db.transaction(async (tx) => {
    const activities: Array<typeof interactions.$inferInsert> = [];
    for (const { prepared, outcome } of items) {
      const { row } = prepared;
      const guard = and(
        eq(emailMessages.workspaceId, workspaceId),
        eq(emailMessages.id, row.id),
        eq(emailMessages.status, "sending"),
      );
      if (outcome.status === "accepted") {
        const updated = await tx
          .update(emailMessages)
          .set({
            status: "sent",
            sentAt: now,
            transport: outcome.transport,
            providerMessageId: outcome.providerId,
            lockedAt: null,
            lastErrorCode: null,
            rendered:
              outcome.transport === "simulated" && prepared.rendered
                ? {
                    subject: prepared.rendered.subject,
                    html: prepared.rendered.html,
                    text: prepared.rendered.text,
                    headers: prepared.rendered.headers,
                  }
                : null,
          })
          .where(guard)
          .returning({ id: emailMessages.id });
        if (updated.length > 0) {
          counters.sent += 1;
          activities.push({
            workspaceId,
            contactId: row.contactId,
            type: "email_sent",
            content: campaigns.get(row.campaignId)?.subject ?? null,
            metadata: { campaignId: row.campaignId, messageId: row.id, transport: outcome.transport },
            createdBy: null,
          });
        }
        continue;
      }
      counters.notAccepted += 1;
      const code = outcome.code;
      if (outcome.status === "retryable" && row.attempts < EMAIL_SEND_MAX_ATTEMPTS) {
        const delay = RETRY_DELAYS_MS[Math.min(row.attempts, RETRY_DELAYS_MS.length) - 1] ?? RETRY_DELAYS_MS[1];
        await tx
          .update(emailMessages)
          .set({
            status: "queued",
            lockedAt: null,
            nextAttemptAt: new Date(now.getTime() + delay),
            lastErrorCode: code,
          })
          .where(guard);
        counters.retried += 1;
      } else {
        await tx
          .update(emailMessages)
          .set({ status: "failed", failedAt: now, lockedAt: null, lastErrorCode: code })
          .where(guard);
        counters.failed += 1;
      }
    }
    if (activities.length > 0) await tx.insert(interactions).values(activities);
  });
  return counters;
}

type BatchResult = "none" | "limit" | "incomplete_sender" | "processed";

async function processOneBatch(
  workspaceId: string,
  transport: EmailTransport,
  now: () => Date,
  batchSize: number,
  summary: DispatchSummary,
  pacing: { lastCallAt: number },
): Promise<BatchResult> {
  const settings = await loadEmailSettingsRow(workspaceId);
  const sender = completeSender(settings);
  if (!sender) {
    log("warn", "email.dispatch.sender_incomplete", { workspaceId });
    return "incomplete_sender";
  }
  const limits = effectiveLimits(settings);

  const due = await db.execute<{ id: string }>(sql`
    select m.id from ${emailMessages} m
    join ${emailCampaigns} c on c.workspace_id = m.workspace_id and c.id = m.campaign_id
    where m.workspace_id = ${workspaceId}::uuid and m.status = 'queued'
      and m.next_attempt_at <= ${now()}::timestamptz and c.status = 'sending'
    limit ${batchSize}`);
  if (due.rows.length === 0) return "none";

  const reservation = await reserveCapacity(workspaceId, due.rows.length, limits, now());
  if (reservation.granted === 0) {
    summary.isLimited = true;
    return "limit";
  }
  if (reservation.granted < due.rows.length) summary.isLimited = true;

  const claim = await claimBatch(workspaceId, reservation.granted, batchSize, now());
  summary.skipped += claim.skipped;
  // Emplacements non utilisés : lignes non réclamées (course) et lignes retirées avant envoi
  await releaseCapacity(workspaceId, reservation.granted - claim.rows.length, now());
  if (claim.claimed === 0) return "none";
  if (claim.rows.length === 0) return "processed";

  const campaigns = await loadCampaigns(workspaceId, [...new Set(claim.rows.map((row) => row.campaignId))]);
  const { fromAddress } = readEmailEnv();
  const prepared = await Promise.all(
    claim.rows.map((row) => prepare(workspaceId, row, campaigns.get(row.campaignId), sender, fromAddress)),
  );

  const results: Array<{ prepared: Prepared; outcome: SendOutcome }> = [];
  const sendable: Prepared[] = [];
  for (const item of prepared) {
    if (item.email) sendable.push(item);
    else results.push({ prepared: item, outcome: { status: "retryable", code: "render_error" } });
  }

  const callTransport = async <T>(run: () => Promise<T>): Promise<T> => {
    const wait = transport.paceMs - (Date.now() - pacing.lastCallAt);
    if (wait > 0) await sleep(wait);
    try {
      return await run();
    } finally {
      pacing.lastCallAt = Date.now();
    }
  };

  // Un appel par lot numéroté (reprise : même lot, même clé d'idempotence) ; aucune transaction ouverte ici
  const byBatch = new Map<string, Prepared[]>();
  for (const item of sendable) byBatch.set(item.row.batchId, [...(byBatch.get(item.row.batchId) ?? []), item]);
  for (const [batchId, items] of byBatch) {
    summary.batches += 1;
    const emails = items.map((item) => item.email as OutgoingEmail);
    let outcomes = await callTransport(() => transport.sendBatch(emails, { idempotencyKey: `batch:${batchId}` }));
    const first = outcomes[0];
    // Lot refusé pour validation : chaque message est retenté seul (une adresse invalide ne fait pas échouer les autres)
    if (
      items.length > 1 &&
      first?.status === "rejected" &&
      first.scope === "batch" &&
      first.code !== "idempotency_conflict"
    ) {
      log("warn", "email.batch.retry", { workspaceId, batchId, size: items.length });
      outcomes = [];
      for (const item of items) {
        outcomes.push(
          await callTransport(() =>
            transport.sendOne(item.email as OutgoingEmail, { idempotencyKey: `msg:${item.row.id}` }),
          ),
        );
      }
    }
    items.forEach((item, index) => {
      results.push({ prepared: item, outcome: outcomes[index] ?? { status: "retryable", code: "bad_response" } });
    });
  }

  const counters = await persistOutcomes(workspaceId, results, campaigns, now());
  await releaseCapacity(workspaceId, counters.notAccepted, now());
  summary.sent += counters.sent;
  summary.retried += counters.retried;
  summary.failed += counters.failed;
  if (counters.failed > 0) log("warn", "email.batch.failed", { workspaceId, failed: counters.failed });
  return "processed";
}

/** Campagnes dont plus aucun message n'est en file ni en cours : `sent`. */
async function completeFinishedCampaigns(workspaceId: string | undefined, now: Date): Promise<number> {
  const rows = await db.execute<{ id: string }>(sql`
    update ${emailCampaigns} c set status = 'sent', completed_at = ${now}::timestamptz, updated_at = ${now}::timestamptz
    where c.status = 'sending'
      ${workspaceId ? sql`and c.workspace_id = ${workspaceId}::uuid` : sql``}
      and not exists (
        select 1 from ${emailMessages} m
        where m.workspace_id = c.workspace_id and m.campaign_id = c.id and m.status in ('queued', 'sending'))
    returning c.id`);
  return rows.rows.length;
}

/** Messages simulés : le contenu rendu est purgé après 30 jours (la ligne et son statut restent). */
async function purgeSimulated(now: Date): Promise<void> {
  await db
    .update(emailMessages)
    .set({ rendered: null })
    .where(
      and(
        sql`${emailMessages.rendered} is not null`,
        lt(emailMessages.sentAt, new Date(now.getTime() - SIMULATED_RETENTION_MS)),
      ),
    );
}

export async function dispatchEmails(options: DispatchOptions = {}): Promise<DispatchSummary> {
  const deadline = Date.now() + (options.deadlineMs ?? DEFAULT_DISPATCH_BUDGET_MS);
  const now = options.now ?? (() => new Date());
  const batchSize = Math.min(options.batchSize ?? EMAIL_BATCH_MAX_SIZE, EMAIL_BATCH_MAX_SIZE);
  const transport = options.transport ?? getEmailTransport();
  const summary: DispatchSummary = {
    sent: 0,
    retried: 0,
    failed: 0,
    skipped: 0,
    reclaimed: 0,
    batches: 0,
    isLimited: false,
    completedCampaigns: 0,
  };
  const pacing = { lastCallAt: 0 };
  log("info", "email.dispatch.start", { transport: transport.kind, scoped: Boolean(options.workspaceId) });

  summary.reclaimed = await reclaimStuck(options.workspaceId, now());
  const workspaceIds = await workspacesWithDueMessages(options.workspaceId, now());
  for (const workspaceId of workspaceIds) {
    while (Date.now() < deadline) {
      const result = await processOneBatch(workspaceId, transport, now, batchSize, summary, pacing);
      if (result !== "processed") break;
    }
  }
  summary.completedCampaigns = await completeFinishedCampaigns(options.workspaceId, now());
  await purgeSimulated(now());
  log("info", "email.dispatch.finish", { ...summary });
  return summary;
}
