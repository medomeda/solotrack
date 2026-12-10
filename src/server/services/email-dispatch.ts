/**
 * Exécuteur de la file d'envoi (ADR 008 §10). Une seule logique, trois déclencheurs : `after()` juste après « Envoyer »,
 * la route `GET /api/cron/email-dispatch` (tâche planifiée Coolify toutes les 5 minutes, ADR 010 §5), et les tests. Garanties :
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
import {
  contacts,
  emailCampaigns,
  emailMessages,
  emailSequenceSteps,
  emailSequenceStepVersions,
  emailSequences,
  interactions,
} from "@/db/schema";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import { readEmailEnv } from "@/server/email/config";
import { brandLogoUrl, type RenderedEmail, renderCampaignEmail } from "@/server/email/render";
import { type EmailTransport, getEmailTransport, type OutgoingEmail, type SendOutcome } from "@/server/email/transport";
import { signUnsubscribeToken } from "@/server/email/unsubscribe-token";
import { type EmailContent, parseStoredEmailContent } from "@/server/schemas/email-content";
import { loadBrandSnapshot } from "@/server/services/email-campaigns";
import {
  completeSender,
  effectiveLimits,
  loadEmailSettingsRow,
  type SenderSettings,
} from "@/server/services/email-settings";
import { releaseCapacity, reserveCapacity } from "@/server/services/email-usage";
import { exclusionReasonSql } from "@/server/services/marketing-eligibility";
import { SEQUENCE_MAX_LATENESS_MS } from "@/server/services/sequence-clock";
import { exitActiveEnrollmentsInTx, uuidArray } from "@/server/services/sequence-enrollment";
import {
  type AdvanceSummary,
  advanceSequences,
  completeFinishedEnrollments,
  recadenceEnrollmentsInTx,
} from "@/server/services/sequence-scheduler";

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
  /** Ordonnanceur des Séquences (étape 0) et fins de parcours. */
  sequences: AdvanceSummary & { completed: number };
};

type ClaimedRow = {
  id: string;
  /** Message de Campagne ; nul pour un message de Séquence. */
  campaignId: string | null;
  /** Message de Séquence : Séquence, e-mail, version figée, inscription (nuls pour une Campagne). */
  sequenceId: string | null;
  stepId: string | null;
  stepVersionId: string | null;
  enrollmentId: string | null;
  contactId: string;
  batchId: string;
  attempts: number;
  email: string;
  firstName: string | null;
  consentSource: string | null;
};

/** Clé du contenu d'un message : sa Campagne, ou la version figée de son e-mail de Séquence. */
function contentKey(row: Pick<ClaimedRow, "campaignId" | "stepVersionId">): string {
  return row.campaignId ? `c:${row.campaignId}` : `v:${row.stepVersionId ?? ""}`;
}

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

/** Parents d'un message de la file : Campagne OU Séquence (jointures externes). */
function dueJoins() {
  return sql`left join ${emailCampaigns} c on c.workspace_id = m.workspace_id and c.id = m.campaign_id
    left join ${emailSequences} s on s.workspace_id = m.workspace_id and s.id = m.sequence_id`;
}

/** Message dû : Campagne en cours d'envoi, ou Séquence ACTIVE (en pause : plus aucun envoi, les messages attendent). */
function dueParent() {
  return sql`((m.campaign_id is not null and c.status = 'sending') or (m.sequence_id is not null and s.status = 'active'))`;
}

async function workspacesWithDueMessages(workspaceId: string | undefined, now: Date): Promise<string[]> {
  const rows = await db.execute<{ workspace_id: string }>(sql`
    select m.workspace_id
    from ${emailMessages} m
    ${dueJoins()}
    where m.status = 'queued' and m.next_attempt_at <= ${now}::timestamptz and ${dueParent()}
      ${workspaceId ? sql`and m.workspace_id = ${workspaceId}::uuid` : sql``}
    group by m.workspace_id
    order by min(coalesce(c.launched_at, m.created_at)) asc`);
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
    // Séquences servies d'abord (ADR 009 §5, point 3) : un e-mail de bienvenue ne glisse pas derrière une newsletter
    const picked = await tx.execute<{
      id: string;
      dispatch_batch_id: string | null;
      enrollment_id: string | null;
      is_late: boolean;
    }>(sql`
      select m.id, m.dispatch_batch_id, m.enrollment_id,
        (m.kind = 'sequence' and m.created_at < ${new Date(now.getTime() - SEQUENCE_MAX_LATENESS_MS)}::timestamptz) as is_late
      from ${emailMessages} m
      ${dueJoins()}
      where m.workspace_id = ${workspaceId}::uuid and m.status = 'queued'
        and m.next_attempt_at <= ${now}::timestamptz and ${dueParent()}
      order by (m.sequence_id is null), coalesce(c.launched_at, m.created_at) asc, m.dispatch_batch_id asc nulls last, m.id asc
      limit ${batchSize}
      for update of m skip locked`);

    // Message de Séquence en file depuis plus de 7 jours (pause, plafond saturé) : abandonné et tracé, emplacement
    // rendu ; l'e-mail suivant de l'inscription est re-cadencé depuis maintenant (pas de cascade d'abandons)
    const late = picked.rows.filter((row) => row.is_late);
    if (late.length > 0) {
      await tx
        .update(emailMessages)
        .set({ status: "skipped", skipReason: "too_late", lockedAt: null })
        .where(
          and(
            eq(emailMessages.workspaceId, workspaceId),
            inArray(
              emailMessages.id,
              late.map((row) => row.id),
            ),
            eq(emailMessages.status, "queued"),
          ),
        );
      await recadenceEnrollmentsInTx(
        tx,
        workspaceId,
        late.flatMap((row) => (row.enrollment_id ? [row.enrollment_id] : [])),
        now,
      );
    }

    // Lots déjà numérotés (reprise, réessai) : entiers ou pas du tout ; ensuite les lignes neuves
    const groups = new Map<string, string[]>();
    const fresh: string[] = [];
    for (const row of picked.rows) {
      if (row.is_late) continue;
      if (row.dispatch_batch_id)
        groups.set(row.dispatch_batch_id, [...(groups.get(row.dispatch_batch_id) ?? []), row.id]);
      else fresh.push(row.id);
    }
    const chosen: string[] = [];
    for (const ids of groups.values()) if (chosen.length + ids.length <= granted) chosen.push(...ids);
    for (const id of fresh) if (chosen.length < granted) chosen.push(id);
    if (chosen.length === 0) return { rows: [], claimed: late.length, skipped: late.length };

    // Contenu figé à la PREMIÈRE réclamation (ADR 009 §4) : version de la révision courante créée au besoin, puis
    // inscrite sur le message (jamais remplacée : les réessais renvoient exactement le même contenu)
    await tx.execute(sql`
      insert into ${emailSequenceStepVersions} (workspace_id, step_id, revision, subject, preview_text, content)
      select st.workspace_id, st.id, st.revision, st.subject, st.preview_text, st.content
      from ${emailSequenceSteps} st
      where st.workspace_id = ${workspaceId}::uuid and st.id in (
        select m.sequence_step_id from ${emailMessages} m
        where m.workspace_id = ${workspaceId}::uuid and m.id = any(${uuidArray(chosen)})
          and m.kind = 'sequence' and m.sequence_step_version_id is null)
      on conflict (workspace_id, step_id, revision) do nothing`);
    const currentVersion = sql`(select v.id from ${emailSequenceStepVersions} v
      join ${emailSequenceSteps} st on st.workspace_id = v.workspace_id and st.id = v.step_id and st.revision = v.revision
      where v.workspace_id = ${emailMessages.workspaceId} and v.step_id = ${emailMessages.sequenceStepId})`;

    const newBatchId = randomUUID();
    const claimedRows = await tx
      .update(emailMessages)
      .set({
        status: "sending",
        lockedAt: now,
        attempts: sql`${emailMessages.attempts} + 1`,
        dispatchBatchId: sql`coalesce(${emailMessages.dispatchBatchId}, ${newBatchId}::uuid)`,
        sequenceStepVersionId: sql`case when ${emailMessages.kind} = 'sequence'
          then coalesce(${emailMessages.sequenceStepVersionId}, ${currentVersion}) else ${emailMessages.sequenceStepVersionId} end`,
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
        sequenceId: emailMessages.sequenceId,
        stepId: emailMessages.sequenceStepId,
        stepVersionId: emailMessages.sequenceStepVersionId,
        enrollmentId: emailMessages.enrollmentId,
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
    // Inscriptions des messages de Séquence retirés pour non-éligibilité : elles sortent (même transaction)
    const exitedEnrollments = new Map<string, string[]>();
    const skip = (reason: string, row: (typeof claimedRows)[number]) => {
      skippedByReason.set(reason, [...(skippedByReason.get(reason) ?? []), row.id]);
      if (row.enrollmentId) exitedEnrollments.set(reason, [...(exitedEnrollments.get(reason) ?? []), row.enrollmentId]);
    };
    for (const row of claimedRows) {
      const contact = row.contactId ? byId.get(row.contactId) : undefined;
      // Parent toujours présent ici (jointure sur la Campagne ou la Séquence ; version posée ci-dessus) : garde de typage
      const hasContent = row.campaignId !== null || row.stepVersionId !== null;
      if (!contact || !row.contactId || !row.batchId || !hasContent) {
        skip("invalid_email", row);
      } else if (contact.reason) {
        skip(contact.reason, row);
      } else {
        rows.push({
          id: row.id,
          campaignId: row.campaignId,
          sequenceId: row.sequenceId,
          stepId: row.stepId,
          stepVersionId: row.stepVersionId,
          enrollmentId: row.enrollmentId,
          contactId: row.contactId,
          batchId: row.batchId,
          attempts: row.attempts,
          email: contact.email,
          firstName: contact.firstName,
          consentSource: contact.consentSource,
        });
      }
    }
    let skipped = late.length;
    for (const [skipReason, ids] of skippedByReason) {
      skipped += ids.length;
      await tx
        .update(emailMessages)
        .set({ status: "skipped", skipReason: skipReason as "unknown_consent", lockedAt: null })
        .where(and(eq(emailMessages.workspaceId, workspaceId), inArray(emailMessages.id, ids)));
    }
    for (const [reason, enrollmentIds] of exitedEnrollments) {
      await exitActiveEnrollmentsInTx(tx, workspaceId, { enrollmentIds }, reason as "unknown_consent");
    }
    return { rows, claimed: claimedRows.length + late.length, skipped };
  });
}

/**
 * Contenu de chaque message du lot, par `contentKey` : Campagne (marque figée au lancement) ou version figée d'un e-mail
 * de Séquence (marque COURANTE, `loadBrandSnapshot`).
 */
async function loadMessageContents(workspaceId: string, rows: ClaimedRow[]): Promise<Map<string, CampaignData>> {
  const campaignIds = [...new Set(rows.flatMap((row) => (row.campaignId ? [row.campaignId] : [])))];
  const versionIds = [
    ...new Set(rows.flatMap((row) => (!row.campaignId && row.stepVersionId ? [row.stepVersionId] : []))),
  ];
  const contents = new Map<string, CampaignData>();
  if (campaignIds.length > 0) {
    for (const [id, data] of await loadCampaigns(workspaceId, campaignIds)) contents.set(`c:${id}`, data);
  }
  if (versionIds.length > 0) {
    const brand = await loadBrandSnapshot(db, workspaceId);
    const versions = await db
      .select({
        id: emailSequenceStepVersions.id,
        subject: emailSequenceStepVersions.subject,
        previewText: emailSequenceStepVersions.previewText,
        content: emailSequenceStepVersions.content,
      })
      .from(emailSequenceStepVersions)
      .where(
        and(eq(emailSequenceStepVersions.workspaceId, workspaceId), inArray(emailSequenceStepVersions.id, versionIds)),
      );
    for (const version of versions) {
      contents.set(`v:${version.id}`, {
        subject: version.subject,
        previewText: version.previewText,
        content: parseStoredEmailContent(version.content),
        brand,
      });
    }
  }
  return contents;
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
          // `content` = objet (non résolu) de la Campagne ou de la version envoyée ; aussi en `metadata.subject`, lu par la
          // fiche contact (correctif du lot 1 : l'objet ne s'y affichait pas)
          const subject = campaigns.get(contentKey(row))?.subject ?? null;
          activities.push({
            workspaceId,
            contactId: row.contactId,
            type: "email_sent",
            content: subject,
            metadata: row.campaignId
              ? { campaignId: row.campaignId, messageId: row.id, transport: outcome.transport, subject }
              : {
                  campaignId: null,
                  sequenceId: row.sequenceId,
                  stepId: row.stepId,
                  stepVersionId: row.stepVersionId,
                  enrollmentId: row.enrollmentId,
                  messageId: row.id,
                  transport: outcome.transport,
                  subject,
                },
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
    ${dueJoins()}
    where m.workspace_id = ${workspaceId}::uuid and m.status = 'queued'
      and m.next_attempt_at <= ${now()}::timestamptz and ${dueParent()}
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

  const campaigns = await loadMessageContents(workspaceId, claim.rows);
  const { fromAddress } = readEmailEnv();
  const prepared = await Promise.all(
    claim.rows.map((row) => prepare(workspaceId, row, campaigns.get(contentKey(row)), sender, fromAddress)),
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
    sequences: { queued: 0, exited: 0, abandoned: 0, reachedEnd: 0, completed: 0 },
  };
  const pacing = { lastCallAt: 0 };
  log("info", "email.dispatch.start", { transport: transport.kind, scoped: Boolean(options.workspaceId) });

  summary.reclaimed = await reclaimStuck(options.workspaceId, now());
  // Étape 0 (ADR 009 §4) : les inscriptions échues mettent leur e-mail suivant en file, avant la réservation du plafond
  const advanced = await advanceSequences({ workspaceId: options.workspaceId, now: now(), deadline });
  summary.sequences = { ...advanced, completed: 0 };
  const workspaceIds = await workspacesWithDueMessages(options.workspaceId, now());
  for (const workspaceId of workspaceIds) {
    while (Date.now() < deadline) {
      const result = await processOneBatch(workspaceId, transport, now, batchSize, summary, pacing);
      if (result !== "processed") break;
    }
  }
  summary.completedCampaigns = await completeFinishedCampaigns(options.workspaceId, now());
  summary.sequences.completed = await completeFinishedEnrollments(options.workspaceId, now());
  await purgeSimulated(now());
  const { sequences, ...counters } = summary;
  log("info", "email.dispatch.finish", {
    ...counters,
    sequencesQueued: sequences.queued,
    sequencesExited: sequences.exited,
    sequencesAbandoned: sequences.abandoned,
    sequencesCompleted: sequences.completed,
  });
  return summary;
}
