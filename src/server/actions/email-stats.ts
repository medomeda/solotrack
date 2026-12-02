"use server";

import { fail, ok, type Result } from "@/lib/result";
import { runAction } from "@/server/actions/run-action";
import { parseDashboardPeriod } from "@/server/schemas/dashboard-period";
import { campaignEngagementSchema, emailOverviewStatsSchema } from "@/server/schemas/email-stats";
import {
  type CampaignEngagement,
  type EmailOverviewStats,
  getCampaignEngagement,
  getEmailOverviewStats,
} from "@/server/services/email-stats";

/** Statistiques de la vue d'ensemble Emails sur une période (lecture : tous les rôles). */
export async function getEmailOverviewStatsAction(input: unknown): Promise<Result<EmailOverviewStats>> {
  return runAction(input, emailOverviewStatsSchema, "read", async (ctx, data) =>
    ok(await getEmailOverviewStats(ctx, parseDashboardPeriod(data))),
  );
}

/** Statistiques d'une Campagne ; « introuvable » aussi pour une Campagne d'un autre workspace. */
export async function getCampaignEngagementAction(input: unknown): Promise<Result<CampaignEngagement>> {
  return runAction(input, campaignEngagementSchema, "read", async (ctx, data) => {
    const stats = await getCampaignEngagement(ctx, data.campaignId);
    return stats ? ok(stats) : fail("NOT_FOUND");
  });
}
