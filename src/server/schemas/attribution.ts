import { z } from "zod";

import { DASHBOARD_PERIOD_PRESETS } from "@/server/schemas/dashboard-period";

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/**
 * Entrée de `getAttributionStatsAction` : mêmes paramètres que l'adresse du tableau de bord
 * (`periode`, `du`, `au`). Une période illisible (`perso` sans dates valides) retombe sur le défaut, comme la page.
 */
export const attributionStatsSchema = z.strictObject({
  periode: z.enum([...DASHBOARD_PERIOD_PRESETS, "perso"]).optional(),
  du: isoDate.optional(),
  au: isoDate.optional(),
});
export type AttributionStatsInput = z.input<typeof attributionStatsSchema>;
