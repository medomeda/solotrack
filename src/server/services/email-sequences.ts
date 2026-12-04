/**
 * Séquences d'e-mails (ADR 009) : CRUD de la Séquence et de ses e-mails, cycle de vie (brouillon, active, en pause),
 * activation avec contrôles bloquants. Toute requête filtre `workspace_id` ; chaque transaction d'écriture verrouille la
 * Séquence (`FOR UPDATE`). Modifiable seulement en brouillon ou en pause (sous-lot 3.1a) ; en `active`, seul le nom change.
 * Journaux `email.sequence.*` : identifiants et compteurs seulement (jamais d'adresse, d'objet ni de contenu).
 */
import { and, asc, count, desc, eq, inArray, isNull, ne, sql } from "drizzle-orm";

import {
  EMAIL_SEQUENCE_STEPS_MAX,
  EMAIL_SEQUENCES_MAX,
  type EmailSequencePauseReason,
  type EmailSequenceStatus,
  type EmailSequenceTriggerType,
} from "@/db/constants";
import {
  emailMessages,
  emailSequenceEnrollments,
  emailSequenceSteps,
  emailSequences,
  quizVersions,
  quizzes,
  tags,
} from "@/db/schema";
import { db } from "@/lib/db";
import { type ActivationIssues, activationIssues, isSequenceEditable } from "@/lib/email-sequence-rules";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import { readEmailEnv } from "@/server/email/config";
import { EMPTY_EMAIL_CONTENT, type EmailContent, parseStoredEmailContent } from "@/server/schemas/email-content";
import type {
  AddStepData,
  MoveStepData,
  SequenceTriggerInput,
  UpdateSequenceSettingsData,
  UpdateStepData,
} from "@/server/schemas/email-sequences";
import type { DbTransaction } from "@/server/services/contacts";
import { completeSender, loadEmailSettingsRow } from "@/server/services/email-settings";
import { getSequenceEngagement, listSequenceStats, type SequenceEngagement } from "@/server/services/email-stats";
import { dueAtSql } from "@/server/services/sequence-clock";
import type { WorkspaceContext } from "@/server/services/workspace-context";

function errName(e: unknown): string {
  return e instanceof Error ? e.name : "unknown";
}

/* -------------------------------------------------------------------------- */
/* Types exposés                                                              */
/* -------------------------------------------------------------------------- */

export type SequenceTriggerView = {
  type: EmailSequenceTriggerType;
  /** Étiquette ou quiz du déclencheur. */
  refId: string;
  /** Nom de l'Étiquette ou titre du quiz ; `null` s'il a été supprimé (afficher « Étiquette supprimée » / « Quiz supprimé »). */
  name: string | null;
  /** Libellé prêt à afficher : « Étiquette ajoutée : Chaud », « Quiz terminé : Talent », « Étiquette supprimée »… */
  label: string;
  isMissing: boolean;
};

export type SequenceSummary = {
  id: string;
  name: string;
  status: EmailSequenceStatus;
  pausedReason: EmailSequencePauseReason | null;
  trigger: SequenceTriggerView | null;
  /** Libellé du déclencheur (« Aucun déclencheur » s'il n'est pas choisi). */
  triggerLabel: string;
  sendHour: number;
  /** E-mails non supprimés. */
  stepCount: number;
  enrolledTotal: number;
  enrolledActive: number;
  /** Clics uniques / délivrés (tous e-mails), `null` si aucun délivré (affiché « — »). */
  clickRate: number | null;
  createdAt: string;
  updatedAt: string;
};

export type SequenceStepView = {
  id: string;
  position: number;
  delayDays: number;
  subject: string;
  previewText: string | null;
  content: EmailContent;
  /** Le contenu stocké est illisible (l'activation le refuse). */
  isContentInvalid: boolean;
  revision: number;
  updatedAt: string;
};

export type SequenceDetail = SequenceSummary & {
  firstActivatedAt: string | null;
  activatedAt: string | null;
  pausedAt: string | null;
  /** Brouillon ou en pause : contenu, e-mails, déclencheur et heure modifiables. */
  isEditable: boolean;
  /** Ordre des e-mails verrouillé (Séquence déjà activée une fois). */
  isReorderLocked: boolean;
  /** Suppression d'un e-mail définitive (jamais activée) ou douce (déjà activée). */
  steps: SequenceStepView[];
  engagement: SequenceEngagement;
  /** Problèmes bloquants et avertissements de l'activation (mêmes règles que l'arbitre serveur). */
  activation: ActivationIssues;
};

/* -------------------------------------------------------------------------- */
/* Messages et erreurs                                                        */
/* -------------------------------------------------------------------------- */

const ACTIVE_MESSAGE = "Mettez la Séquence en pause pour la modifier.";

function activeFail(): Result<never> {
  return fail("VALIDATION", { reason: "sequence_active" }, ACTIVE_MESSAGE);
}

/** Abandon d'une transaction avec un résultat métier (annule toute écriture). */
class Abort extends Error {
  constructor(readonly result: Result<never>) {
    super("abort");
  }
}

/* -------------------------------------------------------------------------- */
/* Lectures                                                                   */
/* -------------------------------------------------------------------------- */

const SEQUENCE_COLUMNS = {
  id: emailSequences.id,
  name: emailSequences.name,
  status: emailSequences.status,
  pausedReason: emailSequences.pausedReason,
  triggerType: emailSequences.triggerType,
  triggerTagId: emailSequences.triggerTagId,
  triggerQuizId: emailSequences.triggerQuizId,
  sendHour: emailSequences.sendHour,
  firstActivatedAt: emailSequences.firstActivatedAt,
  activatedAt: emailSequences.activatedAt,
  pausedAt: emailSequences.pausedAt,
  createdAt: emailSequences.createdAt,
  updatedAt: emailSequences.updatedAt,
};
type SequenceRow = {
  id: string;
  name: string;
  status: string;
  pausedReason: string | null;
  triggerType: string | null;
  triggerTagId: string | null;
  triggerQuizId: string | null;
  sendHour: number;
  firstActivatedAt: Date | null;
  activatedAt: Date | null;
  pausedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
};

function toStatus(value: string): EmailSequenceStatus {
  return value === "active" || value === "paused" ? value : "draft";
}
function toPauseReason(value: string | null): EmailSequencePauseReason | null {
  return value === "manual" || value === "trigger_deleted" ? value : null;
}

type TriggerNames = { tags: Map<string, string>; quizzes: Map<string, string> };

async function loadTriggerNames(
  executor: Pick<typeof db, "select">,
  workspaceId: string,
  rows: readonly Pick<SequenceRow, "triggerTagId" | "triggerQuizId">[],
): Promise<TriggerNames> {
  const tagIds = [...new Set(rows.flatMap((row) => (row.triggerTagId ? [row.triggerTagId] : [])))];
  const quizIds = [...new Set(rows.flatMap((row) => (row.triggerQuizId ? [row.triggerQuizId] : [])))];
  const tagRows =
    tagIds.length > 0
      ? await executor
          .select({ id: tags.id, name: tags.name })
          .from(tags)
          .where(and(eq(tags.workspaceId, workspaceId), inArray(tags.id, tagIds)))
      : [];
  const quizRows =
    quizIds.length > 0
      ? await executor
          .select({ id: quizzes.id, name: quizzes.title })
          .from(quizzes)
          .where(and(eq(quizzes.workspaceId, workspaceId), inArray(quizzes.id, quizIds)))
      : [];
  return {
    tags: new Map(tagRows.map((row) => [row.id, row.name])),
    quizzes: new Map(quizRows.map((row) => [row.id, row.name.trim() || "Quiz sans titre"])),
  };
}

function triggerOf(row: SequenceRow, names: TriggerNames): SequenceTriggerView | null {
  if (row.triggerType === "tag_added" && row.triggerTagId) {
    const name = names.tags.get(row.triggerTagId) ?? null;
    return {
      type: "tag_added",
      refId: row.triggerTagId,
      name,
      label: name ? `Étiquette ajoutée : ${name}` : "Étiquette supprimée",
      isMissing: name === null,
    };
  }
  if (row.triggerType === "quiz_completed" && row.triggerQuizId) {
    const name = names.quizzes.get(row.triggerQuizId) ?? null;
    return {
      type: "quiz_completed",
      refId: row.triggerQuizId,
      name,
      label: name ? `Quiz terminé : ${name}` : "Quiz supprimé",
      isMissing: name === null,
    };
  }
  return null;
}

async function stepCounts(workspaceId: string, sequenceIds: string[]): Promise<Map<string, number>> {
  if (sequenceIds.length === 0) return new Map();
  const rows = await db
    .select({ sequenceId: emailSequenceSteps.sequenceId, total: count() })
    .from(emailSequenceSteps)
    .where(
      and(
        eq(emailSequenceSteps.workspaceId, workspaceId),
        inArray(emailSequenceSteps.sequenceId, sequenceIds),
        isNull(emailSequenceSteps.deletedAt),
      ),
    )
    .groupBy(emailSequenceSteps.sequenceId);
  return new Map(rows.map((row) => [row.sequenceId, row.total]));
}

function toSummary(
  row: SequenceRow,
  names: TriggerNames,
  extra: { stepCount: number; enrolledTotal: number; enrolledActive: number; clickRate: number | null },
): SequenceSummary {
  const trigger = triggerOf(row, names);
  return {
    id: row.id,
    name: row.name,
    status: toStatus(row.status),
    pausedReason: toPauseReason(row.pausedReason),
    trigger,
    triggerLabel: trigger?.label ?? "Aucun déclencheur",
    sendHour: row.sendHour,
    ...extra,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function listSequences(ctx: WorkspaceContext): Promise<SequenceSummary[]> {
  const rows = await db
    .select(SEQUENCE_COLUMNS)
    .from(emailSequences)
    .where(eq(emailSequences.workspaceId, ctx.workspaceId))
    .orderBy(desc(emailSequences.updatedAt), desc(emailSequences.id));
  const ids = rows.map((row) => row.id);
  const [names, steps, stats] = await Promise.all([
    loadTriggerNames(db, ctx.workspaceId, rows),
    stepCounts(ctx.workspaceId, ids),
    listSequenceStats(ctx, ids),
  ]);
  return rows.map((row) => {
    const stat = stats.get(row.id);
    return toSummary(row, names, {
      stepCount: steps.get(row.id) ?? 0,
      enrolledTotal: stat?.enrolledTotal ?? 0,
      enrolledActive: stat?.enrolledActive ?? 0,
      clickRate: stat?.clickRate ?? null,
    });
  });
}

const STEP_COLUMNS = {
  id: emailSequenceSteps.id,
  position: emailSequenceSteps.position,
  delayDays: emailSequenceSteps.delayDays,
  subject: emailSequenceSteps.subject,
  previewText: emailSequenceSteps.previewText,
  content: emailSequenceSteps.content,
  revision: emailSequenceSteps.revision,
  updatedAt: emailSequenceSteps.updatedAt,
};

async function liveSteps(executor: Pick<typeof db, "select">, workspaceId: string, sequenceId: string) {
  return executor
    .select(STEP_COLUMNS)
    .from(emailSequenceSteps)
    .where(
      and(
        eq(emailSequenceSteps.workspaceId, workspaceId),
        eq(emailSequenceSteps.sequenceId, sequenceId),
        isNull(emailSequenceSteps.deletedAt),
      ),
    )
    .orderBy(asc(emailSequenceSteps.position), asc(emailSequenceSteps.id));
}

/** Contexte des contrôles d'activation (lu dans le workspace) : Expéditeur, déclencheur, consentement des quiz. */
async function activationContext(
  executor: Pick<typeof db, "select">,
  workspaceId: string,
  row: SequenceRow,
  names: TriggerNames,
) {
  const settings = await loadEmailSettingsRow(workspaceId);
  const trigger = triggerOf(row, names);
  const reviewedAt = settings.quizConsentReviewedAt;

  let quizConsentReviewed = true;
  let triggerQuizPublished = true;
  if (trigger?.type === "quiz_completed" && !trigger.isMissing) {
    const [quiz] = await executor
      .select({ status: quizzes.status })
      .from(quizzes)
      .where(and(eq(quizzes.workspaceId, workspaceId), eq(quizzes.id, trigger.refId)))
      .limit(1);
    triggerQuizPublished = quiz?.status === "published";
    // Porte du texte (ADR 008 §3) : la version servie doit être publiée APRÈS la confirmation de l'admin
    const [latest] = await executor
      .select({ createdAt: quizVersions.createdAt })
      .from(quizVersions)
      .where(and(eq(quizVersions.workspaceId, workspaceId), eq(quizVersions.quizId, trigger.refId)))
      .orderBy(desc(quizVersions.versionNumber))
      .limit(1);
    quizConsentReviewed = Boolean(reviewedAt && latest && latest.createdAt.getTime() > reviewedAt.getTime());
  } else if (trigger?.type === "tag_added") {
    // Une Étiquette peut venir d'un profil de quiz : rappel tant que le texte n'a jamais été confirmé
    const [published] = await executor
      .select({ id: quizzes.id })
      .from(quizzes)
      .where(and(eq(quizzes.workspaceId, workspaceId), eq(quizzes.status, "published")))
      .limit(1);
    quizConsentReviewed = !published || reviewedAt !== null;
  }

  let sameTriggerActiveCount = 0;
  if (trigger && !trigger.isMissing) {
    const [same] = await executor
      .select({ total: count() })
      .from(emailSequences)
      .where(
        and(
          eq(emailSequences.workspaceId, workspaceId),
          ne(emailSequences.id, row.id),
          eq(emailSequences.status, "active"),
          eq(emailSequences.triggerType, trigger.type),
          trigger.type === "tag_added"
            ? eq(emailSequences.triggerTagId, trigger.refId)
            : eq(emailSequences.triggerQuizId, trigger.refId),
        ),
      );
    sameTriggerActiveCount = same?.total ?? 0;
  }
  const [total] = await executor
    .select({ total: count() })
    .from(emailSequences)
    .where(eq(emailSequences.workspaceId, workspaceId));

  return {
    senderComplete: completeSender(settings) !== null,
    triggerExists: trigger !== null && !trigger.isMissing,
    quizConsentReviewed,
    triggerQuizPublished,
    sameTriggerActiveCount,
    domainConfigured: readEmailEnv().effectiveMode === "simulated" || Boolean(process.env.EMAIL_FROM_ADDRESS),
    limits: { sequenceCount: total?.total ?? 0 },
  };
}

function toTriggerType(value: string | null): EmailSequenceTriggerType | null {
  return value === "tag_added" || value === "quiz_completed" ? value : null;
}

export async function getSequence(ctx: WorkspaceContext, sequenceId: string): Promise<SequenceDetail | null> {
  const row = await loadSequenceRow(db, ctx.workspaceId, sequenceId);
  if (!row) return null;
  const [names, steps, stats, engagement] = await Promise.all([
    loadTriggerNames(db, ctx.workspaceId, [row]),
    liveSteps(db, ctx.workspaceId, sequenceId),
    listSequenceStats(ctx, [sequenceId]),
    getSequenceEngagement(ctx, sequenceId),
  ]);
  const activation = activationIssues({
    sequence: { name: row.name, triggerType: toTriggerType(row.triggerType) },
    steps,
    ...(await activationContext(db, ctx.workspaceId, row, names)),
  });
  const stat = stats.get(sequenceId);
  const status = toStatus(row.status);
  return {
    ...toSummary(row, names, {
      stepCount: steps.length,
      enrolledTotal: stat?.enrolledTotal ?? 0,
      enrolledActive: stat?.enrolledActive ?? 0,
      clickRate: stat?.clickRate ?? null,
    }),
    firstActivatedAt: row.firstActivatedAt?.toISOString() ?? null,
    activatedAt: row.activatedAt?.toISOString() ?? null,
    pausedAt: row.pausedAt?.toISOString() ?? null,
    isEditable: isSequenceEditable(status),
    isReorderLocked: row.firstActivatedAt !== null,
    steps: steps.map((step) => {
      const content = parseStoredEmailContent(step.content);
      return {
        id: step.id,
        position: step.position,
        delayDays: step.delayDays,
        subject: step.subject,
        previewText: step.previewText,
        content: content ?? EMPTY_EMAIL_CONTENT,
        isContentInvalid: content === null,
        revision: step.revision,
        updatedAt: step.updatedAt.toISOString(),
      };
    }),
    engagement: engagement ?? {
      steps: [],
      enrollments: {
        total: 0,
        active: 0,
        completed: 0,
        exited: 0,
        exitedByReason: { unsubscribed: 0, unreachable: 0, unknown_consent: 0, invalid_email: 0 },
      },
      tracksOpens: false,
    },
    activation,
  };
}

async function loadSequenceRow(
  executor: Pick<typeof db, "select">,
  workspaceId: string,
  sequenceId: string,
): Promise<SequenceRow | null> {
  const [row] = await executor
    .select(SEQUENCE_COLUMNS)
    .from(emailSequences)
    .where(and(eq(emailSequences.workspaceId, workspaceId), eq(emailSequences.id, sequenceId)))
    .limit(1);
  return row ?? null;
}

/** Séquence verrouillée dans la transaction (toute écriture la sérialise). */
async function lockSequence(tx: DbTransaction, workspaceId: string, sequenceId: string): Promise<SequenceRow | null> {
  const [row] = await tx
    .select(SEQUENCE_COLUMNS)
    .from(emailSequences)
    .where(and(eq(emailSequences.workspaceId, workspaceId), eq(emailSequences.id, sequenceId)))
    .limit(1)
    .for("update");
  return row ?? null;
}

/** Séquence verrouillée ET modifiable (brouillon ou pause), sinon abandon (`NOT_FOUND` ou `sequence_active`). */
async function lockEditable(tx: DbTransaction, workspaceId: string, sequenceId: string): Promise<SequenceRow> {
  const row = await lockSequence(tx, workspaceId, sequenceId);
  if (!row) throw new Abort(fail("NOT_FOUND"));
  if (!isSequenceEditable(row.status)) throw new Abort(activeFail());
  return row;
}

async function touch(tx: DbTransaction, workspaceId: string, sequenceId: string): Promise<void> {
  await tx
    .update(emailSequences)
    .set({ updatedAt: new Date() })
    .where(and(eq(emailSequences.workspaceId, workspaceId), eq(emailSequences.id, sequenceId)));
}

/** Exécute une écriture transactionnelle ; `Abort` = résultat métier, autre erreur = `INTERNAL` journalisé. */
async function write<T>(
  ctx: WorkspaceContext,
  event: string,
  run: (tx: DbTransaction) => Promise<Result<T>>,
): Promise<Result<T>> {
  try {
    return await db.transaction(run);
  } catch (e) {
    if (e instanceof Abort) return e.result;
    log("error", event, { workspaceId: ctx.workspaceId, errorName: errName(e) });
    return fail("INTERNAL");
  }
}

/* -------------------------------------------------------------------------- */
/* Séquence                                                                   */
/* -------------------------------------------------------------------------- */

/** Brouillon avec un premier e-mail vide, immédiat (`delay_days = 0`). Au plus 50 Séquences par workspace. */
export async function createSequence(
  ctx: WorkspaceContext,
  name: string,
): Promise<Result<{ id: string; stepId: string }>> {
  return write(ctx, "email.sequence.create_failed", async (tx) => {
    const [existing] = await tx
      .select({ total: count() })
      .from(emailSequences)
      .where(eq(emailSequences.workspaceId, ctx.workspaceId));
    if ((existing?.total ?? 0) >= EMAIL_SEQUENCES_MAX) {
      return fail(
        "VALIDATION",
        { reason: "sequence_limit" },
        `Vous avez atteint la limite de ${EMAIL_SEQUENCES_MAX} Séquences : supprimez-en une avant d'en créer une autre.`,
      );
    }
    const [sequence] = await tx
      .insert(emailSequences)
      .values({ workspaceId: ctx.workspaceId, name, createdBy: ctx.userId })
      .returning({ id: emailSequences.id });
    if (!sequence) throw new Error("sequence_insert_empty");
    const [step] = await tx
      .insert(emailSequenceSteps)
      .values({ workspaceId: ctx.workspaceId, sequenceId: sequence.id, position: 0, delayDays: 0 })
      .returning({ id: emailSequenceSteps.id });
    if (!step) throw new Error("step_insert_empty");
    log("info", "email.sequence.created", {
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      sequenceId: sequence.id,
    });
    return ok({ id: sequence.id, stepId: step.id });
  });
}

/** Nom : permis dans tous les statuts (même active). */
export async function renameSequence(
  ctx: WorkspaceContext,
  data: { sequenceId: string; name: string },
): Promise<Result<{ id: string }>> {
  return write(ctx, "email.sequence.rename_failed", async (tx) => {
    const updated = await tx
      .update(emailSequences)
      .set({ name: data.name, updatedAt: new Date() })
      .where(and(eq(emailSequences.workspaceId, ctx.workspaceId), eq(emailSequences.id, data.sequenceId)))
      .returning({ id: emailSequences.id });
    return updated.length > 0 ? ok({ id: data.sequenceId }) : fail("NOT_FOUND");
  });
}

/** Colonnes du déclencheur ; Étiquette ou quiz relus DANS le workspace (un identifiant étranger = `NOT_FOUND`). */
async function triggerColumns(tx: DbTransaction, workspaceId: string, trigger: SequenceTriggerInput) {
  if (trigger.type === "tag_added") {
    const [tag] = await tx
      .select({ id: tags.id })
      .from(tags)
      .where(and(eq(tags.workspaceId, workspaceId), eq(tags.id, trigger.tagId)))
      .limit(1);
    if (!tag) throw new Abort(fail("NOT_FOUND"));
    return { triggerType: "tag_added", triggerTagId: tag.id, triggerQuizId: null };
  }
  const [quiz] = await tx
    .select({ id: quizzes.id })
    .from(quizzes)
    .where(and(eq(quizzes.workspaceId, workspaceId), eq(quizzes.id, trigger.quizId)))
    .limit(1);
  if (!quiz) throw new Abort(fail("NOT_FOUND"));
  return { triggerType: "quiz_completed", triggerTagId: null, triggerQuizId: quiz.id };
}

/**
 * Déclencheur et heure d'envoi (brouillon ou pause). Heure modifiée : échéances des inscriptions actives recalculées
 * depuis leur point de départ (ADR 009 §3), dans la même transaction. Les inscrits gardent leur parcours.
 */
export async function updateSequenceSettings(
  ctx: WorkspaceContext,
  data: UpdateSequenceSettingsData,
): Promise<Result<{ id: string }>> {
  return write(ctx, "email.sequence.settings_failed", async (tx) => {
    const row = await lockEditable(tx, ctx.workspaceId, data.sequenceId);
    const set: Partial<typeof emailSequences.$inferInsert> = { updatedAt: new Date() };
    if (data.trigger) Object.assign(set, await triggerColumns(tx, ctx.workspaceId, data.trigger));
    if (data.sendHour !== undefined) set.sendHour = data.sendHour;
    await tx
      .update(emailSequences)
      .set(set)
      .where(and(eq(emailSequences.workspaceId, ctx.workspaceId), eq(emailSequences.id, row.id)));
    if (data.sendHour !== undefined && data.sendHour !== row.sendHour) {
      await tx.execute(sql`
        update ${emailSequenceEnrollments} e
        set next_due_at = ${dueAtSql(sql`e.anchor_at`, sql`st.delay_days`, sql`${data.sendHour}::int`)}, updated_at = now()
        from ${emailSequenceSteps} st
        where e.workspace_id = ${ctx.workspaceId}::uuid and e.sequence_id = ${row.id}::uuid and e.status = 'active'
          and st.workspace_id = e.workspace_id and st.id = e.next_step_id`);
    }
    return ok({ id: row.id });
  });
}

/* -------------------------------------------------------------------------- */
/* E-mails de la Séquence                                                     */
/* -------------------------------------------------------------------------- */

async function lockStep(tx: DbTransaction, workspaceId: string, sequenceId: string, stepId: string) {
  const [step] = await tx
    .select(STEP_COLUMNS)
    .from(emailSequenceSteps)
    .where(
      and(
        eq(emailSequenceSteps.workspaceId, workspaceId),
        eq(emailSequenceSteps.sequenceId, sequenceId),
        eq(emailSequenceSteps.id, stepId),
        isNull(emailSequenceSteps.deletedAt),
      ),
    )
    .limit(1)
    .for("update");
  if (!step) throw new Abort(fail("NOT_FOUND"));
  return step;
}

/** Positions contiguës (0, 1, 2…) parmi les e-mails non supprimés, dans l'ordre actuel. */
async function compactPositions(tx: DbTransaction, workspaceId: string, sequenceId: string): Promise<void> {
  await tx.execute(sql`
    update ${emailSequenceSteps} st set position = ranked.rn - 1
    from (
      select id, row_number() over (order by position, id) as rn from ${emailSequenceSteps}
      where workspace_id = ${workspaceId}::uuid and sequence_id = ${sequenceId}::uuid and deleted_at is null
    ) ranked
    where st.workspace_id = ${workspaceId}::uuid and st.id = ranked.id and st.position <> ranked.rn - 1`);
}

/**
 * Ajoute un e-mail après `afterStepId` (nul = en tête), au plus 20 non supprimés. Les inscriptions actives qui n'ont pas
 * encore atteint sa place (elles attendaient l'e-mail qui le suit, ou, ajouté à la fin, n'avaient plus d'e-mail suivant)
 * le reçoivent : échéance recalculée depuis leur point de départ. Jamais les inscriptions terminées ou sorties.
 */
export async function addStep(ctx: WorkspaceContext, data: AddStepData): Promise<Result<{ id: string }>> {
  return write(ctx, "email.sequence.step_add_failed", async (tx) => {
    const sequence = await lockEditable(tx, ctx.workspaceId, data.sequenceId);
    const steps = await liveSteps(tx, ctx.workspaceId, sequence.id);
    if (steps.length >= EMAIL_SEQUENCE_STEPS_MAX) {
      return fail(
        "VALIDATION",
        { reason: "step_limit" },
        `Une Séquence contient au plus ${EMAIL_SEQUENCE_STEPS_MAX} e-mails.`,
      );
    }
    let index = 0;
    if (data.afterStepId) {
      const after = steps.findIndex((step) => step.id === data.afterStepId);
      if (after < 0) return fail("NOT_FOUND");
      index = after + 1;
    }
    const follower = steps[index] ?? null;
    // Positions recalculées : le nouvel e-mail prend la place `index`, les suivants reculent d'un cran
    if (follower) {
      await tx.execute(sql`
        update ${emailSequenceSteps} set position = position + 1
        where workspace_id = ${ctx.workspaceId}::uuid and sequence_id = ${sequence.id}::uuid and deleted_at is null
          and position >= ${follower.position}`);
    }
    const [created] = await tx
      .insert(emailSequenceSteps)
      .values({
        workspaceId: ctx.workspaceId,
        sequenceId: sequence.id,
        position: follower ? follower.position : (steps.at(-1)?.position ?? -1) + 1,
        delayDays: data.delayDays,
      })
      .returning({ id: emailSequenceSteps.id });
    if (!created) throw new Error("step_insert_empty");
    await compactPositions(tx, ctx.workspaceId, sequence.id);

    const waiting = follower ? sql`e.next_step_id = ${follower.id}::uuid` : sql`e.next_step_id is null`;
    await tx.execute(sql`
      update ${emailSequenceEnrollments} e
      set next_step_id = ${created.id}::uuid,
        next_due_at = ${dueAtSql(sql`e.anchor_at`, sql`${data.delayDays}::int`, sql`${sequence.sendHour}::int`)},
        updated_at = now()
      where e.workspace_id = ${ctx.workspaceId}::uuid and e.sequence_id = ${sequence.id}::uuid and e.status = 'active'
        and ${waiting}`);
    await touch(tx, ctx.workspaceId, sequence.id);
    return ok({ id: created.id });
  });
}

/**
 * Modifie un e-mail (brouillon ou pause). Objet, aperçu ou contenu changés : `revision + 1` (les messages non encore
 * réclamés partiront avec la nouvelle révision ; ceux déjà envoyés gardent leur version). Délai changé : échéance des
 * inscriptions qui attendent cet e-mail recalculée depuis leur point de départ.
 */
export async function updateStep(ctx: WorkspaceContext, data: UpdateStepData): Promise<Result<{ id: string }>> {
  return write(ctx, "email.sequence.step_update_failed", async (tx) => {
    const sequence = await lockEditable(tx, ctx.workspaceId, data.sequenceId);
    const step = await lockStep(tx, ctx.workspaceId, sequence.id, data.stepId);
    const set: Partial<typeof emailSequenceSteps.$inferInsert> = {};
    let isContentChanged = false;
    if (data.subject !== undefined && data.subject !== step.subject) {
      set.subject = data.subject;
      isContentChanged = true;
    }
    if (data.previewText !== undefined) {
      const previewText = data.previewText?.trim() ? data.previewText : null;
      if (previewText !== step.previewText) {
        set.previewText = previewText;
        isContentChanged = true;
      }
    }
    if (data.content !== undefined && JSON.stringify(data.content) !== JSON.stringify(step.content)) {
      set.content = data.content;
      isContentChanged = true;
    }
    const isDelayChanged = data.delayDays !== undefined && data.delayDays !== step.delayDays;
    if (isDelayChanged) set.delayDays = data.delayDays;
    if (!isContentChanged && !isDelayChanged) return ok({ id: step.id });

    await tx
      .update(emailSequenceSteps)
      .set({
        ...set,
        ...(isContentChanged ? { revision: sql`${emailSequenceSteps.revision} + 1` } : {}),
        updatedAt: new Date(),
      })
      .where(and(eq(emailSequenceSteps.workspaceId, ctx.workspaceId), eq(emailSequenceSteps.id, step.id)));
    if (isDelayChanged) {
      await tx.execute(sql`
        update ${emailSequenceEnrollments} e
        set next_due_at = ${dueAtSql(sql`e.anchor_at`, sql`${data.delayDays ?? 0}::int`, sql`${sequence.sendHour}::int`)},
          updated_at = now()
        where e.workspace_id = ${ctx.workspaceId}::uuid and e.status = 'active' and e.next_step_id = ${step.id}::uuid`);
    }
    await touch(tx, ctx.workspaceId, sequence.id);
    return ok({ id: step.id });
  });
}

/** Réordonner : seulement dans une Séquence jamais activée (aucun inscrit), sinon `reorder_locked`. */
export async function moveStep(ctx: WorkspaceContext, data: MoveStepData): Promise<Result<{ id: string }>> {
  return write(ctx, "email.sequence.step_move_failed", async (tx) => {
    const sequence = await lockEditable(tx, ctx.workspaceId, data.sequenceId);
    if (sequence.firstActivatedAt !== null) {
      return fail(
        "VALIDATION",
        { reason: "reorder_locked" },
        "L'ordre des e-mails ne peut plus changer une fois la Séquence activée.",
      );
    }
    await lockStep(tx, ctx.workspaceId, sequence.id, data.stepId);
    const steps = await liveSteps(tx, ctx.workspaceId, sequence.id);
    const index = steps.findIndex((step) => step.id === data.stepId);
    const neighbor = steps[data.direction === "up" ? index - 1 : index + 1];
    const current = steps[index];
    if (!neighbor || !current) return ok({ id: data.stepId });
    await tx
      .update(emailSequenceSteps)
      .set({ position: neighbor.position, updatedAt: new Date() })
      .where(and(eq(emailSequenceSteps.workspaceId, ctx.workspaceId), eq(emailSequenceSteps.id, current.id)));
    await tx
      .update(emailSequenceSteps)
      .set({ position: current.position, updatedAt: new Date() })
      .where(and(eq(emailSequenceSteps.workspaceId, ctx.workspaceId), eq(emailSequenceSteps.id, neighbor.id)));
    await touch(tx, ctx.workspaceId, sequence.id);
    return ok({ id: data.stepId });
  });
}

/**
 * Supprime un e-mail (brouillon ou pause). Séquence jamais activée : suppression définitive. Sinon suppression douce
 * (`deleted_at`, ses messages et statistiques passés restent) ; les inscriptions qui l'attendaient passent à l'e-mail
 * suivant (échéance depuis leur point de départ) ou en fin de parcours ; ses messages encore en file sont annulés
 * (`step_removed`) : « supprimer un e-mail déjà programmé ne l'envoie pas ». Positions recompactées.
 */
export async function deleteStep(
  ctx: WorkspaceContext,
  data: { sequenceId: string; stepId: string },
): Promise<Result<{ id: string; cancelledMessages: number }>> {
  return write(ctx, "email.sequence.step_delete_failed", async (tx) => {
    const sequence = await lockEditable(tx, ctx.workspaceId, data.sequenceId);
    const step = await lockStep(tx, ctx.workspaceId, sequence.id, data.stepId);

    // Inscriptions qui attendaient cet e-mail -> e-mail suivant (ou fin de parcours)
    await tx.execute(sql`
      with nxt as (
        select st.id, st.delay_days from ${emailSequenceSteps} st
        where st.workspace_id = ${ctx.workspaceId}::uuid and st.sequence_id = ${sequence.id}::uuid
          and st.deleted_at is null and st.id <> ${step.id}::uuid and st.position > ${step.position}
        order by st.position, st.id
        limit 1
      )
      update ${emailSequenceEnrollments} e
      set next_step_id = (select id from nxt),
        next_due_at = case when (select id from nxt) is null then null
          else ${dueAtSql(sql`e.anchor_at`, sql`(select delay_days from nxt)`, sql`${sequence.sendHour}::int`)} end,
        updated_at = now()
      where e.workspace_id = ${ctx.workspaceId}::uuid and e.status = 'active' and e.next_step_id = ${step.id}::uuid`);
    const cancelled = await tx
      .update(emailMessages)
      .set({ status: "cancelled", skipReason: "step_removed", lockedAt: null })
      .where(
        and(
          eq(emailMessages.workspaceId, ctx.workspaceId),
          eq(emailMessages.sequenceStepId, step.id),
          eq(emailMessages.status, "queued"),
        ),
      )
      .returning({ id: emailMessages.id });

    const where = and(eq(emailSequenceSteps.workspaceId, ctx.workspaceId), eq(emailSequenceSteps.id, step.id));
    if (sequence.firstActivatedAt === null) await tx.delete(emailSequenceSteps).where(where);
    else await tx.update(emailSequenceSteps).set({ deletedAt: new Date(), updatedAt: new Date() }).where(where);
    await compactPositions(tx, ctx.workspaceId, sequence.id);
    await touch(tx, ctx.workspaceId, sequence.id);
    log("info", "email.sequence.step_deleted", {
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      sequenceId: sequence.id,
      stepId: step.id,
      cancelledMessages: cancelled.length,
    });
    return ok({ id: step.id, cancelledMessages: cancelled.length });
  });
}

/* -------------------------------------------------------------------------- */
/* Cycle de vie                                                               */
/* -------------------------------------------------------------------------- */

/**
 * Activation ou réactivation (droit `send`) : `draft | paused -> active`, UNE transaction (verrou, contrôles bloquants de
 * `activationIssues`, transition). Double activation : `DUPLICATE` / `already_active`. Contrôle bloquant :
 * `VALIDATION` / `activation_blocked` avec `details.issues`. Renvoie les avertissements (non bloquants).
 * Seuls les événements POSTÉRIEURS à l'activation inscrivent des contacts (aucun rattrapage).
 */
export async function activateSequence(
  ctx: WorkspaceContext,
  sequenceId: string,
): Promise<Result<{ id: string; warnings: string[] }>> {
  const result = await write(ctx, "email.sequence.activate_failed", async (tx) => {
    const row = await lockSequence(tx, ctx.workspaceId, sequenceId);
    if (!row) return fail("NOT_FOUND");
    if (row.status === "active") {
      return fail("DUPLICATE", { reason: "already_active" }, "Cette Séquence est déjà active.");
    }
    const names = await loadTriggerNames(tx, ctx.workspaceId, [row]);
    const steps = await liveSteps(tx, ctx.workspaceId, row.id);
    const issues = activationIssues({
      sequence: { name: row.name, triggerType: toTriggerType(row.triggerType) },
      steps,
      ...(await activationContext(tx, ctx.workspaceId, row, names)),
    });
    if (issues.blocking.length > 0) {
      return fail(
        "VALIDATION",
        { reason: "activation_blocked", issues: issues.blocking.map((issue) => issue.message) },
        "La Séquence ne peut pas encore être activée.",
      );
    }
    const updated = await tx
      .update(emailSequences)
      .set({
        status: "active",
        activatedAt: sql`now()`,
        activatedBy: ctx.userId,
        firstActivatedAt: sql`coalesce(${emailSequences.firstActivatedAt}, now())`,
        pausedReason: null,
        pausedAt: null,
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(emailSequences.workspaceId, ctx.workspaceId),
          eq(emailSequences.id, row.id),
          inArray(emailSequences.status, ["draft", "paused"]),
        ),
      )
      .returning({ id: emailSequences.id });
    if (updated.length === 0) {
      return fail("DUPLICATE", { reason: "already_active" }, "Cette Séquence est déjà active.");
    }
    return ok({
      id: row.id,
      warnings: issues.warnings.map((issue) => issue.message),
      wasPaused: row.status === "paused",
    });
  });
  if (!result.success) return result;
  log("info", result.data.wasPaused ? "email.sequence.resumed" : "email.sequence.activated", {
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    sequenceId,
  });
  return ok({ id: result.data.id, warnings: result.data.warnings });
}

/** Mise en pause (droit `send`) : plus aucune inscription ni aucun envoi ; les messages en file attendent la reprise. */
export async function pauseSequence(ctx: WorkspaceContext, sequenceId: string): Promise<Result<{ id: string }>> {
  const result = await write(ctx, "email.sequence.pause_failed", async (tx) => {
    const updated = await tx
      .update(emailSequences)
      .set({ status: "paused", pausedReason: "manual", pausedAt: sql`now()`, updatedAt: new Date() })
      .where(
        and(
          eq(emailSequences.workspaceId, ctx.workspaceId),
          eq(emailSequences.id, sequenceId),
          eq(emailSequences.status, "active"),
        ),
      )
      .returning({ id: emailSequences.id });
    if (updated.length > 0) return ok({ id: sequenceId });
    const row = await loadSequenceRow(tx, ctx.workspaceId, sequenceId);
    if (!row) return fail("NOT_FOUND");
    if (row.status === "paused") {
      return fail("DUPLICATE", { reason: "already_paused" }, "Cette Séquence est déjà en pause.");
    }
    return fail("VALIDATION", { reason: "not_active" }, "Seule une Séquence active peut être mise en pause.");
  });
  if (result.success) {
    log("info", "email.sequence.paused", { workspaceId: ctx.workspaceId, userId: ctx.userId, sequenceId });
  }
  return result;
}

/**
 * Suppression (droit `delete`), tout statut : e-mails, versions, inscriptions et messages supprimés en cascade ; les
 * Activités des contacts sont conservées. Renvoie le nombre d'inscriptions en cours qui ne recevront plus rien.
 */
export async function deleteSequence(
  ctx: WorkspaceContext,
  sequenceId: string,
): Promise<Result<{ id: string; activeEnrollments: number }>> {
  const result = await write(ctx, "email.sequence.delete_failed", async (tx) => {
    const row = await lockSequence(tx, ctx.workspaceId, sequenceId);
    if (!row) return fail("NOT_FOUND");
    const [active] = await tx
      .select({ total: count() })
      .from(emailSequenceEnrollments)
      .where(
        and(
          eq(emailSequenceEnrollments.workspaceId, ctx.workspaceId),
          eq(emailSequenceEnrollments.sequenceId, sequenceId),
          eq(emailSequenceEnrollments.status, "active"),
        ),
      );
    await tx
      .delete(emailSequences)
      .where(and(eq(emailSequences.workspaceId, ctx.workspaceId), eq(emailSequences.id, sequenceId)));
    return ok({ id: sequenceId, activeEnrollments: active?.total ?? 0 });
  });
  if (result.success) {
    log("info", "email.sequence.deleted", {
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      sequenceId,
      activeEnrollments: result.data.activeEnrollments,
    });
  }
  return result;
}

/** E-mail enregistré d'une Séquence du workspace (aperçu, e-mail de test) ; `null` s'il n'existe pas ou est supprimé. */
export async function loadSequenceStep(
  workspaceId: string,
  sequenceId: string,
  stepId: string,
): Promise<{ subject: string; previewText: string | null; content: unknown } | null> {
  const [step] = await db
    .select({
      subject: emailSequenceSteps.subject,
      previewText: emailSequenceSteps.previewText,
      content: emailSequenceSteps.content,
    })
    .from(emailSequenceSteps)
    .where(
      and(
        eq(emailSequenceSteps.workspaceId, workspaceId),
        eq(emailSequenceSteps.sequenceId, sequenceId),
        eq(emailSequenceSteps.id, stepId),
        isNull(emailSequenceSteps.deletedAt),
      ),
    )
    .limit(1);
  return step ?? null;
}
