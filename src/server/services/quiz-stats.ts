import { and, count, desc, eq, gte, isNotNull, lte, type SQL, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";

import { quizSubmissions, quizVersions, quizVisits, quizzes } from "@/db/schema";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import { parseStoredQuizContent } from "@/server/schemas/quiz-content";
import type { QuizStatsQuery } from "@/server/schemas/quizzes";
import type { WorkspaceContext } from "@/server/services/workspace-context";

/** Libellé d'une origine de trafic sans UTM ni référent. */
export const DIRECT_TRAFFIC_LABEL = "Lien direct";

export type QuizStats = {
  /** Période effective ; `from` nul = depuis toujours (quiz jamais publié). */
  period: { from: Date | null; to: Date };
  visits: number;
  starts: number;
  /** Participations arrivées au résultat (profil calculé), avec ou sans contact (ADR 005 §6). */
  completions: number;
  /** Terminés / démarrages, entre 0 et 1 (0 sans démarrage). */
  completionRate: number;
  /** Participations dont le contact a été capturé (`captured_at` dans la période). */
  captures: number;
  /** Capturés / terminés, entre 0 et 1 (0 sans terminé). */
  captureRate: number;
  /** Répartition des terminés par profil. */
  byProfile: { profileId: string; name: string; count: number; share: number }[];
  /** Source UTM, à défaut hôte du référent, à défaut « Lien direct » ; trié par visites, terminés puis capturés. */
  traffic: { label: string; visits: number; completions: number; captures: number }[];
};

/** `to` absent : aucune borne haute (l'horloge de la base peut devancer celle du serveur de quelques ms). */
function between(column: AnyPgColumn, from: Date | null, to: Date | undefined): SQL | undefined {
  return and(from ? gte(column, from) : undefined, to ? lte(column, to) : undefined);
}

/**
 * Statistiques d'un quiz, toutes requêtes filtrées par `workspace_id` ET `quiz_id` (un quiz d'un autre workspace
 * renvoie `NOT_FOUND`). Visites sur `created_at`, démarrages sur `started_at`, terminés sur `completed_at`, capturés
 * sur `captured_at` (un même e-mail capturé deux fois compte deux captures).
 */
export async function getQuizStats(ctx: WorkspaceContext, query: QuizStatsQuery): Promise<Result<QuizStats>> {
  try {
    const [quiz] = await db
      .select({ id: quizzes.id, firstPublishedAt: quizzes.firstPublishedAt })
      .from(quizzes)
      .where(and(eq(quizzes.workspaceId, ctx.workspaceId), eq(quizzes.id, query.quizId)))
      .limit(1);
    if (!quiz) return fail("NOT_FOUND");

    const from = query.from ?? quiz.firstPublishedAt ?? null;
    const to = query.to;
    const visitScope = and(
      eq(quizVisits.workspaceId, ctx.workspaceId),
      eq(quizVisits.quizId, quiz.id),
      between(quizVisits.createdAt, from, to),
    );
    const completedScope = and(
      eq(quizSubmissions.workspaceId, ctx.workspaceId),
      eq(quizSubmissions.quizId, quiz.id),
      eq(quizSubmissions.status, "completed"),
      between(quizSubmissions.completedAt, from, to),
    );
    const capturedScope = and(
      eq(quizSubmissions.workspaceId, ctx.workspaceId),
      eq(quizSubmissions.quizId, quiz.id),
      isNotNull(quizSubmissions.capturedAt),
      between(quizSubmissions.capturedAt, from, to),
    );
    // Libellé constant en littéral : une expression paramétrée ($1 dans le select, $2 dans le group by) ne serait
    // pas reconnue comme identique par PostgreSQL
    const direct = sql.raw(`'${DIRECT_TRAFFIC_LABEL}'`);
    const visitOrigin = sql<string>`coalesce(${quizVisits.utmSource}, ${quizVisits.referrerHost}, ${direct})`;
    const submissionOrigin = sql<string>`coalesce(${quizSubmissions.utmSource}, ${quizSubmissions.referrerHost}, ${direct})`;

    const [
      [visits],
      [starts],
      [completions],
      [captures],
      profileRows,
      visitTraffic,
      completionTraffic,
      captureTraffic,
      versions,
    ] = await Promise.all([
      db.select({ total: count() }).from(quizVisits).where(visitScope),
      db
        .select({ total: count() })
        .from(quizSubmissions)
        .where(
          and(
            eq(quizSubmissions.workspaceId, ctx.workspaceId),
            eq(quizSubmissions.quizId, quiz.id),
            between(quizSubmissions.startedAt, from, to),
          ),
        ),
      db.select({ total: count() }).from(quizSubmissions).where(completedScope),
      db.select({ total: count() }).from(quizSubmissions).where(capturedScope),
      db
        .select({ profileId: quizSubmissions.profileId, total: count() })
        .from(quizSubmissions)
        .where(completedScope)
        .groupBy(quizSubmissions.profileId),
      db.select({ label: visitOrigin, total: count() }).from(quizVisits).where(visitScope).groupBy(visitOrigin),
      db
        .select({ label: submissionOrigin, total: count() })
        .from(quizSubmissions)
        .where(completedScope)
        .groupBy(submissionOrigin),
      db
        .select({ label: submissionOrigin, total: count() })
        .from(quizSubmissions)
        .where(capturedScope)
        .groupBy(submissionOrigin),
      db
        .select({ content: quizVersions.content })
        .from(quizVersions)
        .where(and(eq(quizVersions.workspaceId, ctx.workspaceId), eq(quizVersions.quizId, quiz.id)))
        .orderBy(desc(quizVersions.versionNumber)),
    ]);

    // Nom d'un profil : celui de la plus récente version qui le contient
    const profileNames = new Map<string, string>();
    for (const version of versions) {
      for (const profile of parseStoredQuizContent(version.content)?.profiles ?? []) {
        if (!profileNames.has(profile.id)) profileNames.set(profile.id, profile.name);
      }
    }

    const completionCount = completions?.total ?? 0;
    const startCount = starts?.total ?? 0;
    const captureCount = captures?.total ?? 0;
    const byProfile = profileRows
      .filter((row): row is { profileId: string; total: number } => row.profileId !== null)
      .map((row) => ({
        profileId: row.profileId,
        name: profileNames.get(row.profileId) ?? "Profil supprimé",
        count: row.total,
        share: completionCount > 0 ? row.total / completionCount : 0,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "fr"));

    type TrafficRow = QuizStats["traffic"][number];
    const traffic = new Map<string, TrafficRow>();
    const entryOf = (label: string): TrafficRow => {
      const entry = traffic.get(label) ?? { label, visits: 0, completions: 0, captures: 0 };
      traffic.set(label, entry);
      return entry;
    };
    for (const row of visitTraffic) entryOf(row.label).visits = row.total;
    for (const row of completionTraffic) entryOf(row.label).completions = row.total;
    for (const row of captureTraffic) entryOf(row.label).captures = row.total;

    return ok({
      period: { from, to: to ?? new Date() },
      visits: visits?.total ?? 0,
      starts: startCount,
      completions: completionCount,
      completionRate: startCount > 0 ? completionCount / startCount : 0,
      captures: captureCount,
      captureRate: completionCount > 0 ? captureCount / completionCount : 0,
      byProfile,
      traffic: [...traffic.values()].sort(
        (a, b) =>
          b.visits - a.visits ||
          b.completions - a.completions ||
          b.captures - a.captures ||
          a.label.localeCompare(b.label, "fr"),
      ),
    });
  } catch (e) {
    log("error", "quiz.stats_failed", {
      workspaceId: ctx.workspaceId,
      quizId: query.quizId,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return fail("INTERNAL");
  }
}
