/**
 * Plafonds d'envoi par réservation atomique (ADR 008 §7). Les compteurs `email_usage` (jour et mois de Paris) sont
 * verrouillés `FOR UPDATE` dans une courte transaction : deux exécutions simultanées ne dépassent jamais le plafond.
 * Une exécution interrompue ne rend pas ses emplacements (prudence : on ne dépasse jamais).
 */
import { and, eq, sql } from "drizzle-orm";

import { emailUsage } from "@/db/schema";
import { db } from "@/lib/db";

const PARIS_DATE = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Jour calendaire AAAA-MM-JJ à Paris. */
export function parisDay(date: Date): string {
  return PARIS_DATE.format(date);
}
/** Premier jour du mois à Paris, AAAA-MM-01. */
export function parisMonthStart(date: Date): string {
  return `${parisDay(date).slice(0, 7)}-01`;
}
/** Lendemain (Paris) du jour donné, AAAA-MM-JJ. */
export function parisNextDay(date: Date): string {
  const [y, m, d] = parisDay(date).split("-").map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
}

export type Limits = { daily: number; monthly: number };
export type Reservation = { granted: number; dayRemaining: number; monthRemaining: number };

/**
 * Réserve jusqu'à `requested` emplacements : accordé = min(demandé, plafond jour - réservé, plafond mois - réservé).
 * Lignes créées à zéro puis verrouillées dans un ordre fixe (jour, mois) : pas d'interblocage.
 */
export async function reserveCapacity(
  workspaceId: string,
  requested: number,
  limits: Limits,
  now: Date,
): Promise<Reservation> {
  const day = parisDay(now);
  const month = parisMonthStart(now);
  return db.transaction(async (tx) => {
    for (const [kind, periodStart] of [
      ["day", day],
      ["month", month],
    ] as const) {
      await tx.insert(emailUsage).values({ workspaceId, kind, periodStart }).onConflictDoNothing();
    }
    const read = async (kind: "day" | "month", periodStart: string) => {
      const [row] = await tx
        .select({ reserved: emailUsage.reservedCount })
        .from(emailUsage)
        .where(
          and(
            eq(emailUsage.workspaceId, workspaceId),
            eq(emailUsage.kind, kind),
            eq(emailUsage.periodStart, periodStart),
          ),
        )
        .for("update");
      return row?.reserved ?? 0;
    };
    const dayReserved = await read("day", day);
    const monthReserved = await read("month", month);
    const dayRoom = Math.max(0, limits.daily - dayReserved);
    const monthRoom = Math.max(0, limits.monthly - monthReserved);
    const granted = Math.max(0, Math.min(requested, dayRoom, monthRoom));
    if (granted > 0) {
      for (const [kind, periodStart] of [
        ["day", day],
        ["month", month],
      ] as const) {
        await tx
          .update(emailUsage)
          .set({ reservedCount: sql`${emailUsage.reservedCount} + ${granted}`, updatedAt: new Date() })
          .where(
            and(
              eq(emailUsage.workspaceId, workspaceId),
              eq(emailUsage.kind, kind),
              eq(emailUsage.periodStart, periodStart),
            ),
          );
      }
    }
    return { granted, dayRemaining: dayRoom - granted, monthRemaining: monthRoom - granted };
  });
}

/** Rend des emplacements non utilisés (message non accepté, retiré avant envoi). Jamais en dessous de zéro. */
export async function releaseCapacity(workspaceId: string, count: number, now: Date): Promise<void> {
  if (count <= 0) return;
  for (const [kind, periodStart] of [
    ["day", parisDay(now)],
    ["month", parisMonthStart(now)],
  ] as const) {
    await db
      .update(emailUsage)
      .set({ reservedCount: sql`greatest(${emailUsage.reservedCount} - ${count}, 0)`, updatedAt: new Date() })
      .where(
        and(
          eq(emailUsage.workspaceId, workspaceId),
          eq(emailUsage.kind, kind),
          eq(emailUsage.periodStart, periodStart),
        ),
      );
  }
}

export type UsageSummary = {
  dayReserved: number;
  monthReserved: number;
  dailyLimit: number;
  monthlyLimit: number;
  /** Plafond du jour atteint : la file reprend le jour suivant (Paris). */
  isDayFull: boolean;
  /** Jour de reprise (AAAA-MM-JJ, Paris) si le plafond du jour est atteint, sinon `null`. */
  resumesOn: string | null;
};

export async function getUsageSummary(workspaceId: string, limits: Limits, now = new Date()): Promise<UsageSummary> {
  const rows = await db
    .select({ kind: emailUsage.kind, periodStart: emailUsage.periodStart, reserved: emailUsage.reservedCount })
    .from(emailUsage)
    .where(eq(emailUsage.workspaceId, workspaceId));
  const day = parisDay(now);
  const month = parisMonthStart(now);
  const dayReserved = rows.find((r) => r.kind === "day" && r.periodStart === day)?.reserved ?? 0;
  const monthReserved = rows.find((r) => r.kind === "month" && r.periodStart === month)?.reserved ?? 0;
  const isDayFull = dayReserved >= limits.daily || monthReserved >= limits.monthly;
  return {
    dayReserved,
    monthReserved,
    dailyLimit: limits.daily,
    monthlyLimit: limits.monthly,
    isDayFull,
    resumesOn: isDayFull ? parisNextDay(now) : null,
  };
}
