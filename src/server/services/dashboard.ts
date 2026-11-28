import { and, asc, desc, eq, sql } from "drizzle-orm";

import { contacts, contactTags, pipelineStages, sources } from "@/db/schema";
import { db } from "@/lib/db";
import {
  buildDashboardTimeline,
  type DashboardPeriod,
  type DashboardTimelineBucket,
} from "@/server/schemas/dashboard-period";
import type { WorkspaceContext } from "@/server/services/workspace-context";

/** Nombre de contacts récents affichés sur le tableau de bord. */
export const DASHBOARD_RECENT_LIMIT = 5;

export type DashboardStageRow = { id: string | null; name: string; color: string | null; count: number };
export type DashboardSourceRow = { id: string | null; name: string; count: number };
export type DashboardRecentContact = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
  createdAt: Date;
  stageName: string | null;
};

export type DashboardStats = {
  /** État de toute la base. */
  total: number;
  /** Contacts portant au moins une étiquette. */
  taggedCount: number;
  /** Contacts de Type Client ou Élève. */
  customerCount: number;
  /** Étapes dans l'ordre du Parcours, puis « Sans étape » s'il y en a. */
  byStage: DashboardStageRow[];
  recentContacts: DashboardRecentContact[];

  /** Sur la période choisie. */
  newInPeriod: number;
  /** Sur la période précédente de même durée. */
  newInPreviousPeriod: number;
  /** Origines des nouveaux contacts de la période, par effectif décroissant ; « Non renseignée » sans origine. */
  newBySource: DashboardSourceRow[];
  timeline: DashboardTimelineBucket[];
};

/** Instant de début (inclus) d'un jour civil de Paris. */
function parisDayStart(isoDate: string) {
  return sql`((${isoDate}::date)::timestamp at time zone 'Europe/Paris')`;
}

/** Créé entre deux jours civils de Paris, bornes incluses. */
function createdBetween(from: string, to: string) {
  return sql`${contacts.createdAt} >= ${parisDayStart(from)} and ${contacts.createdAt} < ${sql`(((${to}::date) + 1)::timestamp at time zone 'Europe/Paris')`}`;
}

/** Jour civil (Paris) du premier contact du workspace, point de départ de la période « Tout » ; null si la base est vide. */
export async function getFirstContactDay(ctx: WorkspaceContext): Promise<string | null> {
  const [row] = await db
    .select({ day: sql<string | null>`to_char(min(${contacts.createdAt}) at time zone 'Europe/Paris', 'YYYY-MM-DD')` })
    .from(contacts)
    .where(eq(contacts.workspaceId, ctx.workspaceId));
  return row?.day ?? null;
}

/** Indicateurs du tableau de bord, tous calculés à la volée et filtrés par workspace. */
export async function getDashboardStats(ctx: WorkspaceContext, period: DashboardPeriod): Promise<DashboardStats> {
  const inWorkspace = eq(contacts.workspaceId, ctx.workspaceId);
  const inPeriod = createdBetween(period.from, period.to);

  const [totalsRows, stageRows, noStageRows, sourceRows, dayRows, recentContacts] = await Promise.all([
    db
      .select({
        total: sql<number>`count(*)::int`,
        taggedCount: sql<number>`(count(*) filter (where exists (
          select 1 from ${contactTags}
          where ${contactTags.contactId} = ${contacts.id} and ${contactTags.workspaceId} = ${contacts.workspaceId}
        )))::int`,
        customerCount: sql<number>`(count(*) filter (where ${contacts.type} in ('client', 'student')))::int`,
        newInPeriod: sql<number>`(count(*) filter (where ${inPeriod}))::int`,
        newInPreviousPeriod: sql<number>`(count(*) filter (where ${createdBetween(period.previousFrom, period.previousTo)}))::int`,
      })
      .from(contacts)
      .where(inWorkspace),
    db
      .select({
        id: pipelineStages.id,
        name: pipelineStages.name,
        color: pipelineStages.color,
        count: sql<number>`count(${contacts.id})::int`,
      })
      .from(pipelineStages)
      .leftJoin(
        contacts,
        and(eq(contacts.workspaceId, pipelineStages.workspaceId), eq(contacts.pipelineStageId, pipelineStages.id)),
      )
      .where(eq(pipelineStages.workspaceId, ctx.workspaceId))
      .groupBy(pipelineStages.id, pipelineStages.name, pipelineStages.color, pipelineStages.position)
      .orderBy(asc(pipelineStages.position), asc(pipelineStages.id)),
    db
      .select({ count: sql<number>`count(*)::int` })
      .from(contacts)
      .where(and(inWorkspace, sql`${contacts.pipelineStageId} is null`)),
    db
      .select({ id: sources.id, name: sources.name, count: sql<number>`count(*)::int` })
      .from(contacts)
      .leftJoin(sources, and(eq(sources.workspaceId, contacts.workspaceId), eq(sources.id, contacts.sourceId)))
      .where(and(inWorkspace, inPeriod))
      .groupBy(sources.id, sources.name)
      .orderBy(desc(sql`count(*)`), asc(sources.name)),
    db
      .select({
        day: sql<string>`to_char(${contacts.createdAt} at time zone 'Europe/Paris', 'YYYY-MM-DD')`,
        count: sql<number>`count(*)::int`,
      })
      .from(contacts)
      .where(and(inWorkspace, inPeriod))
      .groupBy(sql`1`),
    db
      .select({
        id: contacts.id,
        email: contacts.email,
        firstName: contacts.firstName,
        lastName: contacts.lastName,
        createdAt: contacts.createdAt,
        stageName: pipelineStages.name,
      })
      .from(contacts)
      .leftJoin(
        pipelineStages,
        and(eq(pipelineStages.workspaceId, contacts.workspaceId), eq(pipelineStages.id, contacts.pipelineStageId)),
      )
      .where(inWorkspace)
      .orderBy(desc(contacts.createdAt), desc(contacts.id))
      .limit(DASHBOARD_RECENT_LIMIT),
  ]);

  const totals = totalsRows[0];
  const noStageCount = noStageRows[0]?.count ?? 0;
  const byStage: DashboardStageRow[] = [...stageRows];
  if (noStageCount > 0) byStage.push({ id: null, name: "Sans étape", color: null, count: noStageCount });

  return {
    total: totals?.total ?? 0,
    taggedCount: totals?.taggedCount ?? 0,
    customerCount: totals?.customerCount ?? 0,
    byStage,
    recentContacts,
    newInPeriod: totals?.newInPeriod ?? 0,
    newInPreviousPeriod: totals?.newInPreviousPeriod ?? 0,
    newBySource: sourceRows.map((row) => ({ id: row.id, name: row.name ?? "Non renseignée", count: row.count })),
    timeline: buildDashboardTimeline(period, new Map(dayRows.map((row) => [row.day, row.count]))),
  };
}
