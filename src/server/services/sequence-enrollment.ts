/**
 * Inscriptions aux Séquences (ADR 009 §2, §6) : TOUJOURS dans la transaction de l'événement (Étiquette ajoutée, quiz
 * terminé), instructions ensemblistes, jamais de `workspace_id` venu du navigateur (contexte serveur ou workspace du quiz
 * résolu par le serveur). Les clés composites `(workspace_id, …)` refusent en base toute inscription mêlant deux workspaces.
 * Règle de revue (checklist `qa`) : tout nouveau chemin qui crée une liaison `contact_tags` appelle `enrollOnTagLinkedInTx`.
 */
import { type SQL, sql } from "drizzle-orm";

import type { EmailEnrollmentExitReason } from "@/db/constants";
import {
  emailMessages,
  emailSequenceEnrollments,
  emailSequenceSteps,
  emailSequences,
  interactions,
  quizzes,
  tags,
} from "@/db/schema";
import { db } from "@/lib/db";
import type { DbTransaction } from "@/server/services/contacts";
import { dueAtSql } from "@/server/services/sequence-clock";

/** Tableau PostgreSQL d'identifiants en UN paramètre (taille de requête constante, même pour 10 000 contacts). */
export function uuidArray(ids: readonly string[]): SQL {
  return sql`${`{${ids.join(",")}}`}::uuid[]`;
}

type TriggerRef = { tagId: string } | { quizId: string };

/**
 * Inscrit `contactIds` dans chaque Séquence ACTIVE du workspace déclenchée par `trigger` (une instruction) : premier
 * e-mail non supprimé, échéance calculée depuis `at`, `ON CONFLICT DO NOTHING` (une seule inscription par contact et
 * par Séquence, garantie par la base), puis une Activité `sequence_entered` par inscription créée (même instruction).
 */
async function enrollInTx(
  tx: DbTransaction,
  workspaceId: string,
  trigger: TriggerRef,
  contactIds: readonly string[],
  at: Date,
): Promise<{ enrolled: number }> {
  if (contactIds.length === 0) return { enrolled: 0 };
  const isTag = "tagId" in trigger;
  const triggerId = isTag ? trigger.tagId : trigger.quizId;
  const anchor = sql`${at.toISOString()}::timestamptz`;
  const triggerMetadata = isTag
    ? sql`jsonb_build_object('trigger', 'tag_added', 'tagId', ${triggerId}::uuid, 'tagName', seqs.trigger_name)`
    : sql`jsonb_build_object('trigger', 'quiz_completed', 'quizId', ${triggerId}::uuid, 'quizTitle', seqs.trigger_name)`;
  const triggerName = isTag
    ? sql`(select t.name from ${tags} t where t.workspace_id = s.workspace_id and t.id = s.trigger_tag_id)`
    : sql`(select q.title from ${quizzes} q where q.workspace_id = s.workspace_id and q.id = s.trigger_quiz_id)`;
  const triggerMatch = isTag
    ? sql`s.trigger_type = 'tag_added' and s.trigger_tag_id = ${triggerId}::uuid`
    : sql`s.trigger_type = 'quiz_completed' and s.trigger_quiz_id = ${triggerId}::uuid`;

  const result = await tx.execute<{ contact_id: string }>(sql`
    with seqs as (
      select s.id, s.name, s.send_hour, first_step.id as step_id, first_step.delay_days, ${triggerName} as trigger_name
      from ${emailSequences} s
      join lateral (
        select st.id, st.delay_days from ${emailSequenceSteps} st
        where st.workspace_id = s.workspace_id and st.sequence_id = s.id and st.deleted_at is null
        order by st.position, st.id
        limit 1
      ) first_step on true
      where s.workspace_id = ${workspaceId}::uuid and s.status = 'active' and ${triggerMatch}
    ), inserted as (
      insert into ${emailSequenceEnrollments}
        (workspace_id, sequence_id, contact_id, status, next_step_id, anchor_at, next_due_at, enrolled_at)
      select ${workspaceId}::uuid, seqs.id, target.contact_id, 'active', seqs.step_id, ${anchor},
        ${dueAtSql(anchor, sql`seqs.delay_days`, sql`seqs.send_hour`)}, ${anchor}
      from seqs
      cross join (
        select c.id as contact_id from contacts c
        where c.workspace_id = ${workspaceId}::uuid and c.id = any(${uuidArray(contactIds)})
      ) target
      on conflict (workspace_id, sequence_id, contact_id) do nothing
      returning id, sequence_id, contact_id
    )
    insert into ${interactions} (workspace_id, contact_id, type, content, metadata, created_by)
    select ${workspaceId}::uuid, inserted.contact_id, 'sequence_entered', seqs.name,
      jsonb_build_object('sequenceId', inserted.sequence_id, 'enrollmentId', inserted.id) || ${triggerMetadata},
      null
    from inserted join seqs on seqs.id = inserted.sequence_id
    returning contact_id`);
  return { enrolled: result.rows.length };
}

/** Étiquette NOUVELLEMENT liée à ces contacts (liaisons créées par l'appelant, dans SA transaction). */
export function enrollOnTagLinkedInTx(
  tx: DbTransaction,
  workspaceId: string,
  tagId: string,
  contactIds: readonly string[],
  at: Date = new Date(),
): Promise<{ enrolled: number }> {
  return enrollInTx(tx, workspaceId, { tagId }, contactIds, at);
}

/** Quiz terminé AVEC capture (le contact existe), dans la transaction de la capture. */
export function enrollOnQuizCompletedInTx(
  tx: DbTransaction,
  workspaceId: string,
  quizId: string,
  contactId: string,
  at: Date = new Date(),
): Promise<{ enrolled: number }> {
  return enrollInTx(tx, workspaceId, { quizId }, [contactId], at);
}

/**
 * Fait sortir des inscriptions ACTIVES (motif tracé) : `{ contactId }` (désinscription, rebond définitif) ou
 * `{ enrollmentIds }` (ordonnanceur, réclamation). Leurs messages encore en file sont annulés avec le même motif.
 * Une Activité `sequence_exited` par inscription sortie. Renvoie le nombre d'inscriptions sorties.
 */
export async function exitActiveEnrollmentsInTx(
  tx: DbTransaction,
  workspaceId: string,
  ref: { contactId: string } | { enrollmentIds: readonly string[] },
  reason: EmailEnrollmentExitReason,
): Promise<number> {
  if ("enrollmentIds" in ref && ref.enrollmentIds.length === 0) return 0;
  const target =
    "contactId" in ref ? sql`e.contact_id = ${ref.contactId}::uuid` : sql`e.id = any(${uuidArray(ref.enrollmentIds)})`;
  const result = await tx.execute<{ id: string }>(sql`
    with exited as (
      update ${emailSequenceEnrollments} e
      set status = 'exited', exit_reason = ${reason}, exited_at = now(), next_step_id = null, next_due_at = null,
        updated_at = now()
      where e.workspace_id = ${workspaceId}::uuid and e.status = 'active' and ${target}
      returning e.id, e.sequence_id, e.contact_id
    ), cancelled as (
      update ${emailMessages} m
      set status = 'cancelled', skip_reason = ${reason}, locked_at = null
      from exited
      where m.workspace_id = ${workspaceId}::uuid and m.enrollment_id = exited.id and m.status = 'queued'
      returning m.id
    )
    insert into ${interactions} (workspace_id, contact_id, type, content, metadata, created_by)
    select ${workspaceId}::uuid, exited.contact_id, 'sequence_exited', s.name,
      jsonb_build_object('sequenceId', exited.sequence_id, 'enrollmentId', exited.id, 'reason', ${reason}::text),
      null
    from exited
    join ${emailSequences} s on s.workspace_id = ${workspaceId}::uuid and s.id = exited.sequence_id
    returning id`);
  return result.rows.length;
}

function triggerCondition(ref: TriggerRef): SQL {
  return "tagId" in ref
    ? sql`trigger_type = 'tag_added' and trigger_tag_id = ${ref.tagId}::uuid`
    : sql`trigger_type = 'quiz_completed' and trigger_quiz_id = ${ref.quizId}::uuid`;
}

/**
 * Étiquette ou quiz déclencheur supprimé (ADR 009 §6), même transaction que la suppression : les Séquences actives ou en
 * pause qui l'utilisent passent `paused` / `trigger_deleted` (les inscriptions restent intactes ; rien n'est envoyé ni
 * inscrit). Un brouillon garde sa référence (signalée « supprimée » et bloquante à l'activation). Renvoie le nombre.
 */
export async function pauseSequencesForDeletedTriggerInTx(
  tx: DbTransaction,
  workspaceId: string,
  ref: TriggerRef,
): Promise<number> {
  const result = await tx.execute<{ id: string }>(sql`
    update ${emailSequences}
    set status = 'paused', paused_reason = 'trigger_deleted',
      paused_at = case when status = 'paused' then paused_at else now() end, updated_at = now()
    where workspace_id = ${workspaceId}::uuid and status in ('active', 'paused') and ${triggerCondition(ref)}
    returning id`);
  return result.rows.length;
}

/** Impact annoncé avant la suppression d'une Étiquette ou d'un quiz : Séquences (actives ou en pause) mises en pause. */
export async function countSequencesUsingTrigger(workspaceId: string, ref: TriggerRef): Promise<number> {
  const result = await db.execute<{ n: number }>(sql`
    select count(*)::int as n from ${emailSequences}
    where workspace_id = ${workspaceId}::uuid and status in ('active', 'paused') and ${triggerCondition(ref)}`);
  return result.rows[0]?.n ?? 0;
}
