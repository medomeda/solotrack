import { FUNNEL, TOTAL_CONTACTS } from "@/mocks/dashboard";

import { TAG_CLASSES } from "./tag-colors";
import { ColorDot } from "./tag-pill";

const numberFormat = new Intl.NumberFormat("fr-FR");

/** Répartition de la base par étape du Parcours : barre proportionnelle, effectif et part de la base. */
export function FunnelBars() {
  const max = Math.max(...FUNNEL.map((row) => row.count));
  return (
    <ol className="space-y-3">
      {FUNNEL.map((row) => (
        <li key={row.stage} className="grid grid-cols-[7.5rem_minmax(0,1fr)_6.5rem] items-center gap-3 text-sm">
          <span className="flex items-center gap-2 font-medium">
            <ColorDot color={row.color} />
            {row.stage}
          </span>
          <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
            <span
              className={`block h-full rounded-full ${TAG_CLASSES[row.color].dot}`}
              style={{ width: `${(row.count / max) * 100}%` }}
            />
          </span>
          <span className="text-right tabular-nums">
            {numberFormat.format(row.count)}
            <span className="ml-1.5 text-muted-foreground text-xs">
              {Math.round((row.count / TOTAL_CONTACTS) * 100)} %
            </span>
          </span>
        </li>
      ))}
    </ol>
  );
}
