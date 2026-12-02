import { z } from "zod";

/** Période portée par l'adresse (`?periode=…&du=…&au=…`) : toute valeur illisible retombe sur 30 jours. */
export const emailOverviewStatsSchema = z.object({
  periode: z.string().max(10).optional(),
  du: z.string().max(10).optional(),
  au: z.string().max(10).optional(),
});

export const campaignEngagementSchema = z.object({ campaignId: z.uuid() });
