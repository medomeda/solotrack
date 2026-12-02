import { addDays } from "@/server/schemas/dashboard-period";
import type { WeeklyPoint } from "@/server/services/email-stats";

const WIDTH = 600;
const HEIGHT = 140;
const SLOT = WIDTH / 12;
const WEEK_FORMAT = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });

/** « 3 nov. » depuis un jour AAAA-MM-JJ. */
function shortDay(isoDate: string): string {
  return WEEK_FORMAT.format(new Date(`${isoDate}T00:00:00.000Z`));
}

/**
 * Envoyés (barre pleine claire) et destinataires ayant cliqué (barre foncée) des 12 dernières semaines, en SVG.
 * Semaine = lundi au dimanche, à l'heure de Paris ; un message compte dans la semaine de son envoi.
 */
export function WeeklyChart({ points }: { points: readonly WeeklyPoint[] }) {
  const max = Math.max(...points.map((point) => point.sent), 1);
  const summary = points
    .map(
      (point) =>
        `Semaine du ${shortDay(point.weekStart)} au ${shortDay(addDays(point.weekStart, 6))} : ${point.sent} envoyés, ${point.clicks} ayant cliqué`,
    )
    .join(". ");

  return (
    <figure className="space-y-2">
      <svg
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        preserveAspectRatio="none"
        className="h-40 w-full"
        role="img"
        aria-label="Envois et clics par semaine"
      >
        <title>Envois et clics par semaine, sur les 12 dernières semaines</title>
        <desc>{summary}</desc>
        <line x1="0" x2={WIDTH} y1={HEIGHT - 0.5} y2={HEIGHT - 0.5} className="stroke-border" strokeWidth="1" />
        {points.map((point, index) => {
          const sentHeight = point.sent === 0 ? 2 : Math.max((point.sent / max) * (HEIGHT - 4), 3);
          const clickHeight = point.clicks === 0 ? 0 : Math.max((point.clicks / max) * (HEIGHT - 4), 3);
          const x = index * SLOT + SLOT * 0.18;
          const barWidth = SLOT * 0.64;
          return (
            <g key={point.weekStart}>
              <rect
                x={x}
                y={HEIGHT - sentHeight - 1}
                width={barWidth}
                height={sentHeight}
                className={point.sent === 0 ? "fill-muted" : "fill-primary/30"}
              />
              {clickHeight > 0 ? (
                <rect
                  x={x}
                  y={HEIGHT - clickHeight - 1}
                  width={barWidth}
                  height={clickHeight}
                  className="fill-primary"
                />
              ) : null}
            </g>
          );
        })}
      </svg>
      <div className="grid grid-cols-12 text-muted-foreground text-xs tabular-nums" aria-hidden>
        {points.map((point, index) => (
          <span key={point.weekStart} className="overflow-visible whitespace-nowrap">
            {index % 3 === 0 ? shortDay(point.weekStart) : ""}
          </span>
        ))}
      </div>
      <figcaption className="flex flex-wrap gap-x-5 gap-y-1 text-muted-foreground text-xs">
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-sm bg-primary/30" />
          Envoyés
        </span>
        <span className="flex items-center gap-1.5">
          <span aria-hidden className="size-2.5 rounded-sm bg-primary" />
          Destinataires ayant cliqué
        </span>
      </figcaption>
    </figure>
  );
}
