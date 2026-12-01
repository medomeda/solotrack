"use server";

import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import { attributionStatsSchema } from "@/server/schemas/attribution";
import { type DashboardPeriod, parseDashboardPeriod, todayInParis } from "@/server/schemas/dashboard-period";
import { type AttributionStats, getAttributionStats, getFirstAttributionDay } from "@/server/services/attribution";

import { runAction } from "./run-action";

export type AttributionStatsResult = { period: DashboardPeriod; stats: AttributionStats };

/** Tableau « Du canal au client » d'une période (jours civils de Paris) ; lecture pour tous les rôles. */
export async function getAttributionStatsAction(input: unknown): Promise<Result<AttributionStatsResult>> {
  return runAction(input ?? {}, attributionStatsSchema, "read", async (ctx, data) => {
    try {
      const period = parseDashboardPeriod(
        data,
        todayInParis(),
        data.periode === "tout" ? await getFirstAttributionDay(ctx) : null,
      );
      return ok({ period, stats: await getAttributionStats(ctx, period) });
    } catch (e) {
      log("error", "attribution.stats_failed", {
        workspaceId: ctx.workspaceId,
        errorName: e instanceof Error ? e.name : "unknown",
      });
      return fail("INTERNAL");
    }
  });
}
