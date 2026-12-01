/**
 * Reprise des canaux (ADR 007 §4) : donne leur premier canal aux contacts CRÉÉS par un quiz avant l'épic 2.5.
 * Logique du script `scripts/backfill-acquisition-channel.ts` (ici pour être testée sur la base de test).
 *
 *  - candidats : `acquisition_channel IS NULL` ET Activité `contact_created` d'origine `quiz` (un contact importé,
 *    saisi ou créé par l'API n'est JAMAIS candidat, même s'il a repassé ensuite par un quiz) ;
 *  - canal : calculé par `resolveChannel` depuis le `metadata` de la plus ancienne Activité `quiz_completed` ;
 *    sans cette Activité, le contact reste « Non attribué » ;
 *  - écriture : colonnes de canal seulement, `updated_at` inchangé, aucune Activité, jamais d'écrasement
 *    (`acquisition_channel IS NULL` rappelé dans l'UPDATE) ; lots de 500, une transaction par lot ;
 *  - idempotent : un second passage ne trouve plus que les contacts laissés « Non attribué » et ne change rien.
 */
import { and, asc, eq, exists, inArray, isNull, type SQL, sql } from "drizzle-orm";

import type { AcquisitionChannel } from "@/db/constants";
import { contacts, interactions } from "@/db/schema";
import { channelOfQuizActivity } from "@/lib/channel";
import { db } from "@/lib/db";

export const BACKFILL_BATCH_SIZE = 500;
const NIL_UUID = "00000000-0000-0000-0000-000000000000";

export type BackfillWorkspaceReport = {
  workspaceId: string;
  candidates: number;
  /** Contacts qui ont reçu (ou recevraient, en `dryRun`) un canal. */
  updated: number;
  /** Candidats sans Activité `quiz_completed` : laissés « Non attribué ». */
  unattributed: number;
  byChannel: Partial<Record<AcquisitionChannel, number>>;
};

export type BackfillReport = {
  dryRun: boolean;
  candidates: number;
  updated: number;
  unattributed: number;
  workspaces: BackfillWorkspaceReport[];
};

export type BackfillOptions = {
  dryRun?: boolean;
  /** Limite la reprise à un workspace (tests d'isolation) ; absent = tous. */
  workspaceId?: string;
  batchSize?: number;
  /** Hôtes de la plateforme (ignorés comme référents) ; voir `getOwnHosts()`. */
  ownHosts?: readonly string[];
};

/** Canal à écrire pour le `metadata` de la plus ancienne Activité `quiz_completed` (lecture défensive, ne lève jamais). */
export function pickBackfillChannel(
  metadata: unknown,
  ownHosts: readonly string[] = [],
): { channel: AcquisitionChannel; campaign: string | null; isDeclared: boolean } {
  return channelOfQuizActivity(metadata, ownHosts);
}

export async function backfillAcquisitionChannels(options: BackfillOptions = {}): Promise<BackfillReport> {
  const dryRun = options.dryRun ?? false;
  const batchSize = Math.max(1, Math.min(options.batchSize ?? BACKFILL_BATCH_SIZE, BACKFILL_BATCH_SIZE));
  const reports = new Map<string, BackfillWorkspaceReport>();
  const reportOf = (workspaceId: string) => {
    const existing = reports.get(workspaceId);
    if (existing) return existing;
    const created: BackfillWorkspaceReport = { workspaceId, candidates: 0, updated: 0, unattributed: 0, byChannel: {} };
    reports.set(workspaceId, created);
    return created;
  };

  const createdByQuiz = db
    .select({ one: sql`1` })
    .from(interactions)
    .where(
      and(
        eq(interactions.workspaceId, contacts.workspaceId),
        eq(interactions.contactId, contacts.id),
        eq(interactions.type, "contact_created"),
        sql`${interactions.metadata}->>'origin' = 'quiz'`,
      ),
    );

  // Pagination par clé (workspace_id, id) : un contact laissé « Non attribué » reste candidat mais n'est vu qu'une fois
  let after = { workspaceId: NIL_UUID, id: NIL_UUID };
  for (;;) {
    const conditions: (SQL | undefined)[] = [
      isNull(contacts.acquisitionChannel),
      options.workspaceId ? eq(contacts.workspaceId, options.workspaceId) : undefined,
      exists(createdByQuiz),
      sql`(${contacts.workspaceId}, ${contacts.id}) > (${after.workspaceId}::uuid, ${after.id}::uuid)`,
    ];
    const batch = await db
      .select({ workspaceId: contacts.workspaceId, id: contacts.id })
      .from(contacts)
      .where(and(...conditions))
      .orderBy(asc(contacts.workspaceId), asc(contacts.id))
      .limit(batchSize);
    if (batch.length === 0) break;

    // Plus ancienne Activité `quiz_completed` de chaque candidat du lot
    const firstPassages = await db
      .selectDistinctOn([interactions.contactId], {
        workspaceId: interactions.workspaceId,
        contactId: interactions.contactId,
        metadata: interactions.metadata,
      })
      .from(interactions)
      .where(
        and(
          eq(interactions.type, "quiz_completed"),
          inArray(
            interactions.workspaceId,
            batch.map((row) => row.workspaceId),
          ),
          inArray(
            interactions.contactId,
            batch.map((row) => row.id),
          ),
        ),
      )
      .orderBy(asc(interactions.contactId), asc(interactions.createdAt), asc(interactions.id));
    const passageOf = new Map(firstPassages.map((row) => [`${row.workspaceId}:${row.contactId}`, row.metadata]));

    const updates: { workspaceId: string; id: string; channel: ReturnType<typeof pickBackfillChannel> }[] = [];
    for (const contact of batch) {
      const report = reportOf(contact.workspaceId);
      report.candidates += 1;
      const key = `${contact.workspaceId}:${contact.id}`;
      if (!passageOf.has(key)) {
        report.unattributed += 1;
        continue;
      }
      const channel = pickBackfillChannel(passageOf.get(key), options.ownHosts);
      report.updated += 1;
      report.byChannel[channel.channel] = (report.byChannel[channel.channel] ?? 0) + 1;
      updates.push({ workspaceId: contact.workspaceId, id: contact.id, channel });
    }

    if (!dryRun && updates.length > 0) {
      await db.transaction(async (tx) => {
        for (const update of updates) {
          await tx
            .update(contacts)
            .set({
              acquisitionChannel: update.channel.channel,
              acquisitionCampaign: update.channel.campaign,
              isAcquisitionDeclared: update.channel.isDeclared,
              // La date de modification n'est pas déplacée (la valeur actuelle est réécrite : `$onUpdate` ne s'applique pas)
              updatedAt: sql`${contacts.updatedAt}`,
            })
            .where(
              and(
                eq(contacts.workspaceId, update.workspaceId),
                eq(contacts.id, update.id),
                isNull(contacts.acquisitionChannel),
              ),
            );
        }
      });
    }

    const last = batch[batch.length - 1];
    if (!last || batch.length < batchSize) break;
    after = { workspaceId: last.workspaceId, id: last.id };
  }

  const workspaces = [...reports.values()].sort((a, b) => a.workspaceId.localeCompare(b.workspaceId));
  const sum = (key: "candidates" | "updated" | "unattributed") => workspaces.reduce((total, w) => total + w[key], 0);
  return {
    dryRun,
    candidates: sum("candidates"),
    updated: sum("updated"),
    unattributed: sum("unattributed"),
    workspaces,
  };
}
