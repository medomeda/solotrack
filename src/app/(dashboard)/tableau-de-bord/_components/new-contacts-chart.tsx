import type { DashboardGranularity, DashboardTimelineBucket } from "@/server/schemas/dashboard-period";

import { describeBucket, formatBucketLabel, formatCount } from "./dashboard-helpers";

/** Espace entre les barres : plus elles sont nombreuses, plus il est fin. */
function barGap(count: number): string {
  if (count > 40) return "gap-px";
  if (count > 14) return "gap-0.5";
  return "gap-1.5";
}

/** Nombre maximal d'étiquettes sous l'axe : au-delà, une sur N pour rester lisible. */
const MAX_AXIS_LABELS = 7;

/**
 * Histogramme des nouveaux contacts sur la période, en barres CSS (jeton `primary`).
 * Chaque barre porte son libellé complet pour les lecteurs d'écran et en infobulle.
 */
export function NewContactsChart({
  buckets,
  granularity,
}: {
  buckets: DashboardTimelineBucket[];
  granularity: DashboardGranularity;
}) {
  const max = Math.max(...buckets.map((bucket) => bucket.count), 1);
  const labelStep = Math.ceil(buckets.length / MAX_AXIS_LABELS);
  const gap = barGap(buckets.length);

  return (
    <figure className="space-y-2">
      <div className="flex items-start gap-3">
        <span className="w-6 pt-0.5 text-right text-muted-foreground text-xs tabular-nums" aria-hidden>
          {formatCount(max)}
        </span>
        <ol className={`flex h-40 flex-1 items-end border-b ${gap}`} aria-label="Nouveaux contacts par intervalle">
          {buckets.map((bucket) => (
            <li
              key={bucket.start}
              className="group flex h-full min-w-0 flex-1 items-end"
              title={describeBucket(bucket)}
            >
              <span className="sr-only">{describeBucket(bucket)}</span>
              <span
                aria-hidden
                className={`block w-full rounded-t-sm transition-colors ${
                  bucket.count === 0 ? "bg-muted" : "bg-primary/80 group-hover:bg-primary"
                }`}
                style={{ height: bucket.count === 0 ? "2px" : `${Math.max((bucket.count / max) * 100, 3)}%` }}
              />
            </li>
          ))}
        </ol>
      </div>
      <div className={`ml-9 flex ${gap}`} aria-hidden>
        {buckets.map((bucket, index) => (
          <span
            key={bucket.start}
            className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-muted-foreground text-xs"
          >
            {index % labelStep === 0 ? formatBucketLabel(bucket, granularity) : null}
          </span>
        ))}
      </div>
    </figure>
  );
}
