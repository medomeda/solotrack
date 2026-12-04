/**
 * Statistiques d'engagement des e-mails (PRD de phase §6), calculées à la volée et filtrées par workspace.
 * - Messages `kind = 'campaign'` seulement : les tests ne comptent jamais. En production, les messages du transport simulé
 *   sont aussi exclus (PRD §6.1) : ils ne reçoivent jamais de webhook et fausseraient les taux.
 * - Une période porte sur la date d'envoi (jours civils de Paris) : le total de la vue d'ensemble est la somme des Campagnes.
 * - Clics : destinataires uniques (au moins un événement `clicked`), clics totaux à part ; compté depuis `email_events`
 *   (idempotent : un événement rejoué n'existe qu'une fois).
 * - Taux calculés sur les délivrés ; null quand le dénominateur est nul (affiché « — »).
 * - Ouvertures : renvoyées seulement si le réglage du workspace est actif (sinon la clé est absente).
 * Les dates comparées à « maintenant » viennent de `now()` côté base.
 */
import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";

import type { EmailEnrollmentExitReason } from "@/db/constants";
import {
  emailCampaigns,
  emailEvents,
  emailMessages,
  emailSequenceEnrollments,
  emailSequenceSteps,
  emailSequences,
  emailSettings,
} from "@/db/schema";
import { db } from "@/lib/db";
import { addDays, type DashboardPeriod } from "@/server/schemas/dashboard-period";
import type { WorkspaceContext } from "@/server/services/workspace-context";

/**
 * Condition SQL des messages comptés, par nature (`campaign` par défaut : comportement de 3.4 inchangé ; `sequence` pour
 * les statistiques d'une Séquence, mêmes définitions). Les tests (`kind = 'test'`) ne comptent jamais. Le transport simulé
 * n'est exclu qu'en production : en développement, on voit ses essais.
 */
export function countedMessage(kind: "campaign" | "sequence" = "campaign") {
  return process.env.NODE_ENV === "production"
    ? and(eq(emailMessages.kind, kind), sql`${emailMessages.transport} is distinct from 'simulated'`)
    : eq(emailMessages.kind, kind);
}

export const WEEKLY_SERIES_LENGTH = 12;

export type EngagementCounts = {
  sent: number;
  delivered: number;
  /** Destinataires uniques ayant cliqué au moins un lien (scanners de liens compris : indicatif). */
  uniqueClicks: number;
  totalClicks: number;
  unsubscribed: number;
  bounced: number;
  complained: number;
  /** Présent seulement si « Mesurer les ouvertures » est activé ; toujours indicatif. */
  uniqueOpens?: number;
};

export type EngagementRates = {
  /** Délivrés / envoyés. */
  deliveredRate: number | null;
  clickRate: number | null;
  unsubscribeRate: number | null;
  openRate?: number | null;
};

export type EngagementStats = EngagementCounts & EngagementRates;

export type CampaignEngagementRow = EngagementStats & {
  campaignId: string;
  name: string;
  subject: string;
};

export type WeeklyPoint = { weekStart: string; sent: number; clicks: number };

export type EmailOverviewStats = {
  totals: EngagementStats;
  campaigns: CampaignEngagementRow[];
  weekly: WeeklyPoint[];
  tracksOpens: boolean;
};

export type TopLink = { link: string; uniqueClicks: number; totalClicks: number };

export type CampaignEngagement = EngagementStats & { topLinks: TopLink[]; tracksOpens: boolean };

/** Fraction (plafonnée à 1 : un clic reçu avant « délivré » ne donne jamais plus de 100 %), ou null si dénominateur nul. */
export function rate(numerator: number, denominator: number): number | null {
  return denominator > 0 ? Math.min(numerator / denominator, 1) : null;
}

export function withRates(counts: EngagementCounts): EngagementStats {
  return {
    ...counts,
    deliveredRate: rate(counts.delivered, counts.sent),
    clickRate: rate(counts.uniqueClicks, counts.delivered),
    unsubscribeRate: rate(counts.unsubscribed, counts.delivered),
    ...(counts.uniqueOpens === undefined ? {} : { openRate: rate(counts.uniqueOpens, counts.delivered) }),
  };
}

function sumCounts(rows: readonly EngagementCounts[], tracksOpens: boolean): EngagementCounts {
  const total: EngagementCounts = {
    sent: 0,
    delivered: 0,
    uniqueClicks: 0,
    totalClicks: 0,
    unsubscribed: 0,
    bounced: 0,
    complained: 0,
    ...(tracksOpens ? { uniqueOpens: 0 } : {}),
  };
  for (const row of rows) {
    total.sent += row.sent;
    total.delivered += row.delivered;
    total.uniqueClicks += row.uniqueClicks;
    total.totalClicks += row.totalClicks;
    total.unsubscribed += row.unsubscribed;
    total.bounced += row.bounced;
    total.complained += row.complained;
    if (total.uniqueOpens !== undefined) total.uniqueOpens += row.uniqueOpens ?? 0;
  }
  return total;
}

async function tracksOpensOf(workspaceId: string): Promise<boolean> {
  const [row] = await db
    .select({ trackOpens: emailSettings.trackOpens })
    .from(emailSettings)
    .where(eq(emailSettings.workspaceId, workspaceId))
    .limit(1);
  return row?.trackOpens === true;
}

/** Nombre d'événements d'un type par message du workspace (sous-requête jointe aux messages). */
function eventCountsByMessage(workspaceId: string, type: "clicked" | "opened", alias: string) {
  return db
    .select({ messageId: emailEvents.messageId, n: sql<number>`count(*)::int`.as(`${alias}_n`) })
    .from(emailEvents)
    .where(and(eq(emailEvents.workspaceId, workspaceId), eq(emailEvents.type, type)))
    .groupBy(emailEvents.messageId)
    .as(alias);
}

/** Instant de début (inclus) d'un jour civil de Paris. */
function parisDayStart(isoDate: string) {
  return sql`((${isoDate}::date)::timestamp at time zone 'Europe/Paris')`;
}

type AggregateRow = {
  sent: number;
  delivered: number;
  uniqueClicks: number;
  totalClicks: number;
  unsubscribed: number;
  bounced: number;
  complained: number;
  uniqueOpens: number;
};

function toCounts(row: AggregateRow, tracksOpens: boolean): EngagementCounts {
  const { uniqueOpens, ...rest } = row;
  return tracksOpens ? { ...rest, uniqueOpens } : rest;
}

/** Vue d'ensemble : totaux, Campagnes de la période (par date d'envoi) et série des 12 dernières semaines. */
export async function getEmailOverviewStats(
  ctx: WorkspaceContext,
  period: DashboardPeriod,
): Promise<EmailOverviewStats> {
  const workspaceId = ctx.workspaceId;
  const tracksOpens = await tracksOpensOf(workspaceId);
  const clicks = eventCountsByMessage(workspaceId, "clicked", "click_counts");
  const opens = eventCountsByMessage(workspaceId, "opened", "open_counts");

  const aggregates = {
    sent: sql<number>`count(*)::int`,
    delivered: sql<number>`(count(*) filter (where ${emailMessages.deliveredAt} is not null))::int`,
    uniqueClicks: sql<number>`count(${clicks.n})::int`,
    totalClicks: sql<number>`coalesce(sum(${clicks.n}), 0)::int`,
    unsubscribed: sql<number>`(count(*) filter (where ${emailMessages.unsubscribedAt} is not null))::int`,
    bounced: sql<number>`(count(*) filter (where ${emailMessages.bouncedAt} is not null))::int`,
    complained: sql<number>`(count(*) filter (where ${emailMessages.complainedAt} is not null))::int`,
    // Sans le réglage, aucune ouverture n'est lue ni renvoyée
    uniqueOpens: tracksOpens ? sql<number>`count(${opens.n})::int` : sql<number>`0`,
  };
  const joinOpens = tracksOpens;

  const base = (extraWhere: ReturnType<typeof and>) => {
    const query = db
      .select({
        campaignId: emailMessages.campaignId,
        name: emailCampaigns.name,
        subject: emailCampaigns.subject,
        ...aggregates,
      })
      .from(emailMessages)
      .innerJoin(
        emailCampaigns,
        and(eq(emailCampaigns.workspaceId, emailMessages.workspaceId), eq(emailCampaigns.id, emailMessages.campaignId)),
      )
      .leftJoin(clicks, eq(clicks.messageId, emailMessages.id));
    return (joinOpens ? query.leftJoin(opens, eq(opens.messageId, emailMessages.id)) : query)
      .where(extraWhere)
      .groupBy(emailMessages.campaignId, emailCampaigns.name, emailCampaigns.subject);
  };

  const rows = await base(
    and(
      eq(emailMessages.workspaceId, workspaceId),
      countedMessage(),
      sql`${emailMessages.sentAt} >= ${parisDayStart(period.from)}`,
      sql`${emailMessages.sentAt} < ${parisDayStart(addDays(period.to, 1))}`,
    ),
  ).orderBy(desc(sql`max(${emailMessages.sentAt})`));

  // `campaignId` toujours présent (jointure interne sur la Campagne) : garde de typage seulement
  const campaigns: CampaignEngagementRow[] = rows.flatMap((row) =>
    row.campaignId === null
      ? []
      : [
          {
            campaignId: row.campaignId,
            name: row.name,
            subject: row.subject,
            ...withRates(toCounts(row, tracksOpens)),
          },
        ],
  );
  const totals = withRates(
    sumCounts(
      campaigns.map((row) => row),
      tracksOpens,
    ),
  );

  return { totals, campaigns, weekly: await weeklySeries(workspaceId, clicks), tracksOpens };
}

/** Douze semaines civiles de Paris (lundi), la semaine en cours comprise ; semaine d'envoi du message. */
async function weeklySeries(
  workspaceId: string,
  clicks: ReturnType<typeof eventCountsByMessage>,
): Promise<WeeklyPoint[]> {
  const currentWeek = sql`date_trunc('week', now() at time zone 'Europe/Paris')`;
  const current = await db.execute<{ week_start: string }>(
    sql`select to_char(${currentWeek}, 'YYYY-MM-DD') as week_start`,
  );
  const currentWeekStart = current.rows[0]?.week_start ?? "";
  const weekOfSend = sql`to_char(date_trunc('week', ${emailMessages.sentAt} at time zone 'Europe/Paris'), 'YYYY-MM-DD')`;
  const rows = await db
    .select({
      weekStart: sql<string>`${weekOfSend}`.as("week_start"),
      sent: sql<number>`count(*)::int`,
      clicks: sql<number>`count(${clicks.n})::int`,
    })
    .from(emailMessages)
    .leftJoin(clicks, eq(clicks.messageId, emailMessages.id))
    .where(
      and(
        eq(emailMessages.workspaceId, workspaceId),
        countedMessage(),
        sql`${emailMessages.sentAt} >= ((${currentWeek} - interval '${sql.raw(String((WEEKLY_SERIES_LENGTH - 1) * 7))} days') at time zone 'Europe/Paris')`,
      ),
    )
    .groupBy(weekOfSend);

  const byWeek = new Map(rows.map((row) => [row.weekStart, row]));
  return Array.from({ length: WEEKLY_SERIES_LENGTH }, (_, index) => {
    const weekStart = addDays(currentWeekStart, -7 * (WEEKLY_SERIES_LENGTH - 1 - index));
    const row = byWeek.get(weekStart);
    return { weekStart, sent: row?.sent ?? 0, clicks: row?.clicks ?? 0 };
  });
}

/** Statistiques d'une Campagne (tous ses messages) ; null si elle n'existe pas dans le workspace. */
export async function getCampaignEngagement(
  ctx: WorkspaceContext,
  campaignId: string,
): Promise<CampaignEngagement | null> {
  const workspaceId = ctx.workspaceId;
  const [campaign] = await db
    .select({ id: emailCampaigns.id })
    .from(emailCampaigns)
    .where(and(eq(emailCampaigns.workspaceId, workspaceId), eq(emailCampaigns.id, campaignId)))
    .limit(1);
  if (!campaign) return null;

  const tracksOpens = await tracksOpensOf(workspaceId);
  const clicks = eventCountsByMessage(workspaceId, "clicked", "click_counts");
  const opens = eventCountsByMessage(workspaceId, "opened", "open_counts");
  const query = db
    .select({
      sent: sql<number>`(count(*) filter (where ${emailMessages.sentAt} is not null))::int`,
      delivered: sql<number>`(count(*) filter (where ${emailMessages.deliveredAt} is not null))::int`,
      uniqueClicks: sql<number>`count(${clicks.n})::int`,
      totalClicks: sql<number>`coalesce(sum(${clicks.n}), 0)::int`,
      unsubscribed: sql<number>`(count(*) filter (where ${emailMessages.unsubscribedAt} is not null))::int`,
      bounced: sql<number>`(count(*) filter (where ${emailMessages.bouncedAt} is not null))::int`,
      complained: sql<number>`(count(*) filter (where ${emailMessages.complainedAt} is not null))::int`,
      uniqueOpens: tracksOpens ? sql<number>`count(${opens.n})::int` : sql<number>`0`,
    })
    .from(emailMessages)
    .leftJoin(clicks, eq(clicks.messageId, emailMessages.id));
  const [row] = await (tracksOpens ? query.leftJoin(opens, eq(opens.messageId, emailMessages.id)) : query).where(
    and(eq(emailMessages.workspaceId, workspaceId), countedMessage(), eq(emailMessages.campaignId, campaignId)),
  );

  const linkRows = await db
    .select({
      link: sql<string>`${emailEvents.data}->>'link'`,
      uniqueClicks: sql<number>`count(distinct ${emailEvents.messageId})::int`,
      totalClicks: sql<number>`count(*)::int`,
    })
    .from(emailEvents)
    .innerJoin(
      emailMessages,
      and(eq(emailMessages.workspaceId, emailEvents.workspaceId), eq(emailMessages.id, emailEvents.messageId)),
    )
    .where(
      and(
        eq(emailEvents.workspaceId, workspaceId),
        eq(emailEvents.type, "clicked"),
        countedMessage(),
        eq(emailMessages.campaignId, campaignId),
        sql`${emailEvents.data}->>'link' is not null`,
      ),
    )
    .groupBy(sql`${emailEvents.data}->>'link'`)
    .orderBy(desc(sql`count(distinct ${emailEvents.messageId})`), desc(sql`count(*)`))
    .limit(10);

  const counts = row ? toCounts(row, tracksOpens) : sumCounts([], tracksOpens);
  return { ...withRates(counts), topLinks: linkRows, tracksOpens };
}

/* -------------------------------------------------------------------------- */
/* Séquences (ADR 009 §11) : mêmes définitions, groupées par e-mail           */
/* -------------------------------------------------------------------------- */

export type SequenceStepEngagement = EngagementStats & {
  stepId: string;
  position: number;
  subject: string;
  /** E-mail supprimé (suppression douce) : ses messages passés restent comptés. */
  isDeleted: boolean;
  /** E-mails abandonnés car trop en retard (`too_late`). */
  abandoned: number;
};

export type EnrollmentCounts = {
  total: number;
  active: number;
  completed: number;
  exited: number;
  exitedByReason: Record<EmailEnrollmentExitReason, number>;
};

export type SequenceEngagement = {
  steps: SequenceStepEngagement[];
  enrollments: EnrollmentCounts;
  tracksOpens: boolean;
};

const ZERO_EXITS: Record<EmailEnrollmentExitReason, number> = {
  unsubscribed: 0,
  unreachable: 0,
  unknown_consent: 0,
  invalid_email: 0,
};

/** Décomptes d'inscriptions par statut et motif de sortie, pour plusieurs Séquences du workspace. */
export async function enrollmentCountsBySequence(
  workspaceId: string,
  sequenceIds: readonly string[],
): Promise<Map<string, EnrollmentCounts>> {
  const map = new Map<string, EnrollmentCounts>();
  if (sequenceIds.length === 0) return map;
  const rows = await db
    .select({
      sequenceId: emailSequenceEnrollments.sequenceId,
      status: emailSequenceEnrollments.status,
      exitReason: emailSequenceEnrollments.exitReason,
      total: sql<number>`count(*)::int`,
    })
    .from(emailSequenceEnrollments)
    .where(
      and(
        eq(emailSequenceEnrollments.workspaceId, workspaceId),
        inArray(emailSequenceEnrollments.sequenceId, [...sequenceIds]),
      ),
    )
    .groupBy(emailSequenceEnrollments.sequenceId, emailSequenceEnrollments.status, emailSequenceEnrollments.exitReason);
  for (const row of rows) {
    const counts = map.get(row.sequenceId) ?? {
      total: 0,
      active: 0,
      completed: 0,
      exited: 0,
      exitedByReason: { ...ZERO_EXITS },
    };
    counts.total += row.total;
    if (row.status === "active") counts.active += row.total;
    else if (row.status === "completed") counts.completed += row.total;
    else if (row.status === "exited") {
      counts.exited += row.total;
      const reason = row.exitReason as EmailEnrollmentExitReason | null;
      if (reason && reason in counts.exitedByReason) counts.exitedByReason[reason] += row.total;
    }
    map.set(row.sequenceId, counts);
  }
  return map;
}

/**
 * Statistiques d'une Séquence, par e-mail (envoyés, délivrés, clics uniques et totaux, désinscriptions, rebonds,
 * plaintes, taux sur les délivrés, « abandonnés »), et décomptes d'inscriptions. `null` si elle n'existe pas dans le
 * workspace. Les totaux de la vue d'ensemble, eux, restent ceux des Campagnes (`countedMessage()` par défaut).
 */
export async function getSequenceEngagement(
  ctx: WorkspaceContext,
  sequenceId: string,
): Promise<SequenceEngagement | null> {
  const workspaceId = ctx.workspaceId;
  const [sequence] = await db
    .select({ id: emailSequences.id })
    .from(emailSequences)
    .where(and(eq(emailSequences.workspaceId, workspaceId), eq(emailSequences.id, sequenceId)))
    .limit(1);
  if (!sequence) return null;

  const tracksOpens = await tracksOpensOf(workspaceId);
  const clicks = eventCountsByMessage(workspaceId, "clicked", "click_counts");
  const opens = eventCountsByMessage(workspaceId, "opened", "open_counts");
  const query = db
    .select({
      stepId: emailMessages.sequenceStepId,
      sent: sql<number>`(count(*) filter (where ${emailMessages.sentAt} is not null))::int`,
      delivered: sql<number>`(count(*) filter (where ${emailMessages.deliveredAt} is not null))::int`,
      uniqueClicks: sql<number>`count(${clicks.n})::int`,
      totalClicks: sql<number>`coalesce(sum(${clicks.n}), 0)::int`,
      unsubscribed: sql<number>`(count(*) filter (where ${emailMessages.unsubscribedAt} is not null))::int`,
      bounced: sql<number>`(count(*) filter (where ${emailMessages.bouncedAt} is not null))::int`,
      complained: sql<number>`(count(*) filter (where ${emailMessages.complainedAt} is not null))::int`,
      uniqueOpens: tracksOpens ? sql<number>`count(${opens.n})::int` : sql<number>`0`,
      abandoned: sql<number>`(count(*) filter (where ${emailMessages.status} = 'skipped' and ${emailMessages.skipReason} = 'too_late'))::int`,
    })
    .from(emailMessages)
    .leftJoin(clicks, eq(clicks.messageId, emailMessages.id));
  const rows = await (tracksOpens ? query.leftJoin(opens, eq(opens.messageId, emailMessages.id)) : query)
    .where(
      and(
        eq(emailMessages.workspaceId, workspaceId),
        countedMessage("sequence"),
        eq(emailMessages.sequenceId, sequenceId),
      ),
    )
    .groupBy(emailMessages.sequenceStepId);
  const byStep = new Map(rows.flatMap((row) => (row.stepId ? [[row.stepId, row] as const] : [])));

  const steps = await db
    .select({
      id: emailSequenceSteps.id,
      position: emailSequenceSteps.position,
      subject: emailSequenceSteps.subject,
      deletedAt: emailSequenceSteps.deletedAt,
    })
    .from(emailSequenceSteps)
    .where(and(eq(emailSequenceSteps.workspaceId, workspaceId), eq(emailSequenceSteps.sequenceId, sequenceId)))
    .orderBy(asc(emailSequenceSteps.position), asc(emailSequenceSteps.id));

  const stepStats: SequenceStepEngagement[] = steps
    // Un e-mail supprimé n'apparaît que s'il a des messages (ses statistiques passées restent lisibles)
    .filter((step) => step.deletedAt === null || byStep.has(step.id))
    .map((step) => {
      const row = byStep.get(step.id);
      const {
        abandoned,
        stepId: _stepId,
        ...aggregate
      } = row ?? {
        stepId: step.id,
        sent: 0,
        delivered: 0,
        uniqueClicks: 0,
        totalClicks: 0,
        unsubscribed: 0,
        bounced: 0,
        complained: 0,
        uniqueOpens: 0,
        abandoned: 0,
      };
      return {
        stepId: step.id,
        position: step.position,
        subject: step.subject,
        isDeleted: step.deletedAt !== null,
        abandoned,
        ...withRates(toCounts(aggregate, tracksOpens)),
      };
    });

  const enrollments = (await enrollmentCountsBySequence(workspaceId, [sequenceId])).get(sequenceId) ?? {
    total: 0,
    active: 0,
    completed: 0,
    exited: 0,
    exitedByReason: { ...ZERO_EXITS },
  };
  return { steps: stepStats, enrollments, tracksOpens };
}

export type SequenceListStats = { enrolledTotal: number; enrolledActive: number; clickRate: number | null };

/** Liste des Séquences : inscrits (total, en cours) et taux de clic (clics uniques / délivrés, tous e-mails confondus). */
export async function listSequenceStats(
  ctx: WorkspaceContext,
  sequenceIds: readonly string[],
): Promise<Map<string, SequenceListStats>> {
  const map = new Map<string, SequenceListStats>();
  if (sequenceIds.length === 0) return map;
  const workspaceId = ctx.workspaceId;
  const clicks = eventCountsByMessage(workspaceId, "clicked", "click_counts");
  const rows = await db
    .select({
      sequenceId: emailMessages.sequenceId,
      delivered: sql<number>`(count(*) filter (where ${emailMessages.deliveredAt} is not null))::int`,
      uniqueClicks: sql<number>`count(${clicks.n})::int`,
    })
    .from(emailMessages)
    .leftJoin(clicks, eq(clicks.messageId, emailMessages.id))
    .where(
      and(
        eq(emailMessages.workspaceId, workspaceId),
        countedMessage("sequence"),
        inArray(emailMessages.sequenceId, [...sequenceIds]),
      ),
    )
    .groupBy(emailMessages.sequenceId);
  const engagement = new Map(rows.flatMap((row) => (row.sequenceId ? [[row.sequenceId, row] as const] : [])));
  const enrollments = await enrollmentCountsBySequence(workspaceId, sequenceIds);
  for (const id of sequenceIds) {
    const row = engagement.get(id);
    const counts = enrollments.get(id);
    map.set(id, {
      enrolledTotal: counts?.total ?? 0,
      enrolledActive: counts?.active ?? 0,
      clickRate: row ? rate(row.uniqueClicks, row.delivered) : null,
    });
  }
  return map;
}
