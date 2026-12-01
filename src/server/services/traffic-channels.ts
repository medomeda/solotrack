/**
 * Passages par canal (ADR 007 §5) : agrégation en DEUX temps partagée par la page Attribution et les statistiques
 * d'un quiz, pour ne dupliquer ni la règle ni les alias en SQL.
 *  1. SQL : GROUP BY des valeurs brutes (lower(btrim())) de `utm_source`, `utm_medium`, `referrer_host` ;
 *  2. TypeScript : chaque groupe passe par `resolveObservedChannel` (canal OBSERVÉ, sans « connu par »), les comptes s'additionnent.
 * Toutes les requêtes sont filtrées par `workspace_id` (et `quiz_id` si demandé).
 */
import { and, eq, isNotNull, type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import type { AcquisitionChannel } from "@/db/constants";
import { quizSubmissions, quizVisits } from "@/db/schema";
import { resolveObservedChannel } from "@/lib/channel";
import { db } from "@/lib/db";
import { getOwnHosts } from "@/server/services/own-hosts";

export type ChannelFunnel = { visits: number; starts: number; completions: number; captures: number };

export type TrafficScope = {
  workspaceId: string;
  /** Un seul quiz (statistiques d'un quiz) ; absent = tous les quiz du workspace (Attribution). */
  quizId?: string;
  /** Borne de période appliquée à la colonne de date de chaque mesure ; `undefined` = pas de borne. */
  range: (column: AnyPgColumn) => SQL | undefined;
};

type RawGroup = { source: string | null; medium: string | null; host: string | null; total: number };

/** Début (inclus) du jour civil `from` et fin (exclue : lendemain de `to`) à Paris, comparés à une colonne `timestamptz`. */
export function parisDaysRange(column: AnyPgColumn, from: string, to: string): SQL {
  return sql`${column} >= ((${from}::date)::timestamp at time zone 'Europe/Paris') and ${column} < (((${to}::date) + 1)::timestamp at time zone 'Europe/Paris')`;
}

/** Comptes par canal observé ; seuls les canaux rencontrés sont présents. */
export async function countTrafficByChannel(scope: TrafficScope): Promise<Map<AcquisitionChannel, ChannelFunnel>> {
  const { workspaceId, quizId, range } = scope;

  const visitWhere = and(
    eq(quizVisits.workspaceId, workspaceId),
    quizId ? eq(quizVisits.quizId, quizId) : undefined,
    range(quizVisits.createdAt),
  );
  const submissionWhere = (...conditions: (SQL | undefined)[]) =>
    and(
      eq(quizSubmissions.workspaceId, workspaceId),
      quizId ? eq(quizSubmissions.quizId, quizId) : undefined,
      ...conditions,
    );

  const groupsOf = async (
    table: typeof quizVisits | typeof quizSubmissions,
    where: SQL | undefined,
  ): Promise<RawGroup[]> =>
    db
      .select({
        source: sql<string | null>`lower(btrim(${table.utmSource}))`,
        medium: sql<string | null>`lower(btrim(${table.utmMedium}))`,
        host: sql<string | null>`lower(btrim(${table.referrerHost}))`,
        total: sql<number>`count(*)::int`,
      })
      .from(table)
      .where(where)
      .groupBy(sql`1`, sql`2`, sql`3`);

  const [visits, starts, completions, captures] = await Promise.all([
    groupsOf(quizVisits, visitWhere),
    groupsOf(quizSubmissions, submissionWhere(range(quizSubmissions.startedAt))),
    groupsOf(
      quizSubmissions,
      submissionWhere(eq(quizSubmissions.status, "completed"), range(quizSubmissions.completedAt)),
    ),
    groupsOf(
      quizSubmissions,
      submissionWhere(isNotNull(quizSubmissions.capturedAt), range(quizSubmissions.capturedAt)),
    ),
  ]);

  const ownHosts = getOwnHosts();
  const result = new Map<AcquisitionChannel, ChannelFunnel>();
  const add = (groups: RawGroup[], metric: keyof ChannelFunnel) => {
    for (const group of groups) {
      const { channel } = resolveObservedChannel({
        utmSource: group.source,
        utmMedium: group.medium,
        referrerHost: group.host,
        ownHosts,
      });
      const entry = result.get(channel) ?? { visits: 0, starts: 0, completions: 0, captures: 0 };
      entry[metric] += group.total;
      result.set(channel, entry);
    }
  };
  add(visits, "visits");
  add(starts, "starts");
  add(completions, "completions");
  add(captures, "captures");
  return result;
}
