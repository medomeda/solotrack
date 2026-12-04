/**
 * Ordonnanceur des Séquences (ADR 009 §4) : étape 0 de `dispatchEmails`, avant la réservation du plafond. Par lot de
 * 200 inscriptions au plus, UNE transaction sans appel réseau :
 * 1. réclamation `FOR UPDATE OF e SKIP LOCKED` des inscriptions actives d'une Séquence active, échues, SANS message
 *    encore en file ou en cours (garde d'ordre : un seul e-mail en attente par inscription) ;
 * 2. éligibilité (`exclusionReasonSql`) : non éligible = sortie tracée, aucun message ;
 * 3. retard de plus de 7 jours = message `skipped` / `too_late` (trace), aucun envoi ;
 * 4. sinon message `queued` (`dedupe_key = sequence:<inscription>:<e-mail>`, `ON CONFLICT DO NOTHING`) ;
 * 5. avancement vers l'e-mail suivant (`anchor_at = now`, échéance `dueAtSql`), ou fin de parcours.
 * `completeFinishedEnrollments` (fin d'exécution) passe ensuite à `completed` les inscriptions arrivées au bout.
 * Journaux : identifiants et compteurs seulement.
 */
import { type SQL, sql } from "drizzle-orm";

import type { EmailEnrollmentExitReason } from "@/db/constants";
import {
  contacts,
  emailMessages,
  emailSequenceEnrollments,
  emailSequenceSteps,
  emailSequences,
  interactions,
} from "@/db/schema";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import type { DbTransaction } from "@/server/services/contacts";
import { exclusionReasonSql } from "@/server/services/marketing-eligibility";
import { dueAtSql, SEQUENCE_MAX_LATENESS_MS } from "@/server/services/sequence-clock";
import { exitActiveEnrollmentsInTx, uuidArray } from "@/server/services/sequence-enrollment";

export const SEQUENCE_BATCH_SIZE = 200;

export type AdvanceSummary = {
  /** Messages mis en file. */
  queued: number;
  /** Inscriptions sorties (non éligibles). */
  exited: number;
  /** E-mails abandonnés (`too_late`). */
  abandoned: number;
  /** Inscriptions arrivées en fin de parcours (plus d'e-mail suivant). */
  reachedEnd: number;
};

export type AdvanceOptions = {
  workspaceId?: string;
  now: Date;
  /** Instant limite (ms, horloge de l'application) au-delà duquel on ne réclame plus de lot. */
  deadline: number;
  batchSize?: number;
};

const EXIT_REASONS: readonly EmailEnrollmentExitReason[] = [
  "unsubscribed",
  "unreachable",
  "unknown_consent",
  "invalid_email",
];

function toExitReason(value: string): EmailEnrollmentExitReason {
  return EXIT_REASONS.find((reason) => reason === value) ?? "invalid_email";
}

/**
 * Avance des inscriptions vers leur e-mail suivant (premier e-mail non supprimé de position supérieure à l'e-mail
 * courant `next_step_id`), point de départ = `at`. Sans suivant : fin de parcours (`next_step_id` et échéance nuls).
 * Renvoie le nombre d'inscriptions arrivées en fin de parcours.
 */
export async function advanceEnrollmentsInTx(
  tx: DbTransaction,
  enrollmentIds: readonly string[],
  at: Date,
): Promise<number> {
  if (enrollmentIds.length === 0) return 0;
  const anchor = sql`${at.toISOString()}::timestamptz`;
  const result = await tx.execute<{ next_step_id: string | null }>(sql`
    with nxt as (
      select e.id as enrollment_id, n.id as step_id, n.delay_days, s.send_hour
      from ${emailSequenceEnrollments} e
      join ${emailSequences} s on s.workspace_id = e.workspace_id and s.id = e.sequence_id
      join ${emailSequenceSteps} cur on cur.workspace_id = e.workspace_id and cur.id = e.next_step_id
      left join lateral (
        select st.id, st.delay_days from ${emailSequenceSteps} st
        where st.workspace_id = e.workspace_id and st.sequence_id = e.sequence_id and st.deleted_at is null
          and st.id <> cur.id and st.position > cur.position
        order by st.position, st.id
        limit 1
      ) n on true
      where e.id = any(${uuidArray(enrollmentIds)}) and e.status = 'active'
    )
    update ${emailSequenceEnrollments} e
    set anchor_at = ${anchor}, next_step_id = nxt.step_id,
      next_due_at = case when nxt.step_id is null then null
        else ${dueAtSql(anchor, sql`nxt.delay_days`, sql`nxt.send_hour`)} end,
      updated_at = now()
    from nxt
    where e.id = nxt.enrollment_id
    returning e.next_step_id`);
  return result.rows.filter((row) => row.next_step_id === null).length;
}

/**
 * Re-cadence l'e-mail suivant depuis `at` (retard de plus de 7 jours constaté à la réclamation d'un message déjà en
 * file) : évite une cascade d'abandons.
 */
export async function recadenceEnrollmentsInTx(
  tx: DbTransaction,
  workspaceId: string,
  enrollmentIds: readonly string[],
  at: Date,
): Promise<void> {
  if (enrollmentIds.length === 0) return;
  const anchor = sql`${at.toISOString()}::timestamptz`;
  await tx.execute(sql`
    update ${emailSequenceEnrollments} e
    set anchor_at = ${anchor}, next_due_at = ${dueAtSql(anchor, sql`st.delay_days`, sql`s.send_hour`)}, updated_at = now()
    from ${emailSequenceSteps} st, ${emailSequences} s
    where e.workspace_id = ${workspaceId}::uuid and e.id = any(${uuidArray(enrollmentIds)}) and e.status = 'active'
      and st.workspace_id = e.workspace_id and st.id = e.next_step_id
      and s.workspace_id = e.workspace_id and s.id = e.sequence_id`);
}

type ClaimedEnrollment = {
  id: string;
  workspace_id: string;
  reason: string | null;
};

/** Un lot : réclamation, sorties, mise en file ou abandon, avancement. Renvoie le nombre d'inscriptions réclamées. */
async function advanceOneBatch(
  workspaceId: string | undefined,
  now: Date,
  batchSize: number,
  summary: AdvanceSummary,
): Promise<number> {
  return db.transaction(async (tx) => {
    const nowSql = sql`${now.toISOString()}::timestamptz`;
    const lateThreshold = sql`${new Date(now.getTime() - SEQUENCE_MAX_LATENESS_MS).toISOString()}::timestamptz`;
    const scope: SQL = workspaceId ? sql`and e.workspace_id = ${workspaceId}::uuid` : sql``;
    const claimed = await tx.execute<ClaimedEnrollment>(sql`
      select e.id, e.workspace_id, ${exclusionReasonSql()} as reason
      from ${emailSequenceEnrollments} e
      join ${emailSequences} s on s.workspace_id = e.workspace_id and s.id = e.sequence_id and s.status = 'active'
      join ${contacts} on ${contacts.workspaceId} = e.workspace_id and ${contacts.id} = e.contact_id
      where e.status = 'active' and e.next_step_id is not null and e.next_due_at <= ${nowSql} ${scope}
        and not exists (
          select 1 from ${emailMessages} m
          where m.workspace_id = e.workspace_id and m.enrollment_id = e.id and m.status in ('queued', 'sending'))
      order by e.next_due_at, e.id
      limit ${batchSize}
      for update of e skip locked`);
    const rows = claimed.rows;
    if (rows.length === 0) return 0;

    // 2. Non éligibles : sortie tracée (par workspace et par motif), aucun message
    const exits = new Map<string, { workspaceId: string; reason: EmailEnrollmentExitReason; ids: string[] }>();
    const proceed: ClaimedEnrollment[] = [];
    for (const row of rows) {
      if (row.reason) {
        const reason = toExitReason(row.reason);
        const key = `${row.workspace_id}:${reason}`;
        const group = exits.get(key) ?? { workspaceId: row.workspace_id, reason, ids: [] };
        group.ids.push(row.id);
        exits.set(key, group);
      } else proceed.push(row);
    }
    for (const group of exits.values()) {
      summary.exited += await exitActiveEnrollmentsInTx(
        tx,
        group.workspaceId,
        { enrollmentIds: group.ids },
        group.reason,
      );
    }
    if (proceed.length === 0) return rows.length;

    // 3 + 4. Un message par inscription : abandonné (retard > 7 jours) ou mis en file. `created_at` = horloge de
    // l'exécution (sert la règle du retard à la réclamation, même horloge injectable).
    const ids = proceed.map((row) => row.id);
    const inserted = await tx.execute<{ status: string }>(sql`
      insert into ${emailMessages}
        (workspace_id, sequence_id, sequence_step_id, enrollment_id, contact_id, kind, status, skip_reason, dedupe_key,
         next_attempt_at, created_at)
      select e.workspace_id, e.sequence_id, e.next_step_id, e.id, e.contact_id, 'sequence',
        case when e.next_due_at < ${lateThreshold} then 'skipped' else 'queued' end,
        case when e.next_due_at < ${lateThreshold} then 'too_late' else null end,
        'sequence:' || e.id::text || ':' || e.next_step_id::text,
        case when e.next_due_at < ${lateThreshold} then null else ${nowSql} end,
        ${nowSql}
      from ${emailSequenceEnrollments} e
      where e.id = any(${uuidArray(ids)})
      on conflict (workspace_id, dedupe_key) do nothing
      returning status`);
    for (const row of inserted.rows) {
      if (row.status === "queued") summary.queued += 1;
      else summary.abandoned += 1;
    }

    // 5. Avancement vers l'e-mail suivant (ou fin de parcours)
    summary.reachedEnd += await advanceEnrollmentsInTx(tx, ids, now);
    return rows.length;
  });
}

/** Avance les inscriptions échues, lot par lot, jusqu'à épuisement ou jusqu'au budget de temps. */
export async function advanceSequences(options: AdvanceOptions): Promise<AdvanceSummary> {
  const batchSize = Math.max(1, Math.min(options.batchSize ?? SEQUENCE_BATCH_SIZE, SEQUENCE_BATCH_SIZE));
  const summary: AdvanceSummary = { queued: 0, exited: 0, abandoned: 0, reachedEnd: 0 };
  while (Date.now() < options.deadline) {
    const claimed = await advanceOneBatch(options.workspaceId, options.now, batchSize, summary);
    if (claimed < batchSize) break;
  }
  if (summary.queued + summary.exited + summary.abandoned > 0) {
    log("info", "email.sequence.advanced", { scoped: Boolean(options.workspaceId), ...summary });
  }
  return summary;
}

/**
 * Fin de parcours (en fin d'exécution) : inscriptions actives sans e-mail suivant et sans message en file ni en cours
 * -> `completed`, Activité `sequence_exited` motif `completed` (tracée APRÈS le dernier envoi). Renvoie le nombre.
 */
export async function completeFinishedEnrollments(workspaceId: string | undefined, now: Date): Promise<number> {
  const scope: SQL = workspaceId ? sql`and e.workspace_id = ${workspaceId}::uuid` : sql``;
  const result = await db.execute<{ id: string }>(sql`
    with done as (
      update ${emailSequenceEnrollments} e
      set status = 'completed', completed_at = ${now.toISOString()}::timestamptz, updated_at = now()
      where e.status = 'active' and e.next_step_id is null ${scope}
        and not exists (
          select 1 from ${emailMessages} m
          where m.workspace_id = e.workspace_id and m.enrollment_id = e.id and m.status in ('queued', 'sending'))
      returning e.id, e.workspace_id, e.sequence_id, e.contact_id
    )
    insert into ${interactions} (workspace_id, contact_id, type, content, metadata, created_by)
    select done.workspace_id, done.contact_id, 'sequence_exited', s.name,
      jsonb_build_object('sequenceId', done.sequence_id, 'enrollmentId', done.id, 'reason', 'completed'), null
    from done join ${emailSequences} s on s.workspace_id = done.workspace_id and s.id = done.sequence_id
    returning id`);
  return result.rows.length;
}
