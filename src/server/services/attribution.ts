/**
 * Statistiques d'attribution (épic 2.5, ADR 007 §5, spec §11.2) : « Du canal au client » pour une période de jours
 * civils de Paris. Lecture seule, toutes requêtes filtrées par `workspace_id` ; aucune donnée personnelle.
 *  - Passages (visites, démarrages, terminés, capturés) : calculés à la lecture, canal OBSERVÉ, quiz du workspace.
 *  - Contacts (nouveaux contacts, clients) : par premier canal figé du contact (`acquisition_channel`, NULL = « Non attribué »).
 */
import { and, eq, sql } from "drizzle-orm";

import type { AcquisitionChannel } from "@/db/constants";
import { contacts, quizSubmissions, quizVisits } from "@/db/schema";
import { toAcquisitionChannel } from "@/lib/channel";
import { db } from "@/lib/db";
import { channelLabel } from "@/lib/labels";
import type { DashboardPeriod } from "@/server/schemas/dashboard-period";
import { countTrafficByChannel, parisDaysRange } from "@/server/services/traffic-channels";
import type { WorkspaceContext } from "@/server/services/workspace-context";

export type AttributionCounts = {
  /** Ouvertures de la page publique d'un quiz (passage). */
  visits: number;
  /** Participations ayant répondu à la première question (passage). */
  starts: number;
  /** Participations arrivées au résultat (passage). */
  completions: number;
  /** Participations ayant laissé un e-mail valide (passage). */
  captures: number;
  /** Contacts créés dans la période dont le premier canal est celui-ci (contact). */
  newContacts: number;
  /** Parmi eux, ceux dont le Type est aujourd'hui Client ou Élève (contact). */
  clients: number;
};

/** Une ligne du tableau ; `channel: null` = « Non attribué » (passages toujours à 0). */
export type AttributionRow = AttributionCounts & { channel: AcquisitionChannel | null };

/** Lignes ayant au moins une valeur non nulle, triées par nouveaux contacts, visites puis libellé ; `total` = somme des lignes. */
export type AttributionStats = { rows: AttributionRow[]; total: AttributionCounts };

const emptyCounts = (): AttributionCounts => ({
  visits: 0,
  starts: 0,
  completions: 0,
  captures: 0,
  newContacts: 0,
  clients: 0,
});

export async function getAttributionStats(ctx: WorkspaceContext, period: DashboardPeriod): Promise<AttributionStats> {
  const [funnels, contactRows] = await Promise.all([
    countTrafficByChannel({
      workspaceId: ctx.workspaceId,
      range: (column) => parisDaysRange(column, period.from, period.to),
    }),
    db
      .select({
        channel: contacts.acquisitionChannel,
        newContacts: sql<number>`count(*)::int`,
        clients: sql<number>`(count(*) filter (where ${contacts.type} in ('client', 'student')))::int`,
      })
      .from(contacts)
      .where(and(eq(contacts.workspaceId, ctx.workspaceId), parisDaysRange(contacts.createdAt, period.from, period.to)))
      .groupBy(contacts.acquisitionChannel),
  ]);

  // Clé « null » : ligne « Non attribué »
  const byChannel = new Map<AcquisitionChannel | null, AttributionCounts>();
  const entryOf = (channel: AcquisitionChannel | null) => {
    const entry = byChannel.get(channel) ?? emptyCounts();
    byChannel.set(channel, entry);
    return entry;
  };
  for (const [channel, funnel] of funnels) Object.assign(entryOf(channel), funnel);
  for (const row of contactRows) {
    // Valeur inconnue (alias retiré) : « Autre », jamais une ligne inventée (le CHECK de la base l'interdit déjà)
    const entry = entryOf(toAcquisitionChannel(row.channel));
    entry.newContacts += row.newContacts;
    entry.clients += row.clients;
  }

  const rows: AttributionRow[] = [...byChannel]
    .map(([channel, counts]) => ({ channel, ...counts }))
    .filter((row) => Object.values(counts(row)).some((value) => value > 0))
    .sort(
      (a, b) =>
        b.newContacts - a.newContacts ||
        b.visits - a.visits ||
        channelLabel(a.channel).localeCompare(channelLabel(b.channel), "fr"),
    );

  const total = emptyCounts();
  for (const row of rows) {
    for (const key of Object.keys(total) as (keyof AttributionCounts)[]) total[key] += row[key];
  }
  return { rows, total };
}

function counts(row: AttributionRow): AttributionCounts {
  const { channel: _channel, ...rest } = row;
  return rest;
}

/**
 * Jour civil (Paris) du premier signe d'activité du workspace (premier contact, première visite ou première
 * participation d'un quiz) : point de départ de la période « Tout ». Les passages précèdent souvent le premier contact ;
 * partir du seul premier contact ferait perdre des visites à « Tout » (moins qu'à « 12 mois »). Null si rien n'existe.
 */
export async function getFirstAttributionDay(ctx: WorkspaceContext): Promise<string | null> {
  const [row] = await db
    .select({
      day: sql<string | null>`to_char(least(
        (select min(${contacts.createdAt}) from ${contacts} where ${contacts.workspaceId} = ${ctx.workspaceId}),
        (select min(${quizVisits.createdAt}) from ${quizVisits} where ${quizVisits.workspaceId} = ${ctx.workspaceId}),
        (select min(${quizSubmissions.startedAt}) from ${quizSubmissions} where ${quizSubmissions.workspaceId} = ${ctx.workspaceId})
      ) at time zone 'Europe/Paris', 'YYYY-MM-DD')`,
    })
    .from(sql`(select 1) as one`);
  return row?.day ?? null;
}
