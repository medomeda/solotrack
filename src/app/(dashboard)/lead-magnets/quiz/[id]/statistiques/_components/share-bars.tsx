import { formatCount } from "./stats-helpers";

export type ShareBarRow = { key: string; label: string; value: number; detail: string };

/**
 * Répartition en barres horizontales proportionnelles à la plus grande valeur (rendu du tableau de bord).
 * La barre reste au jeton `primary` : un profil n'a pas de couleur propre.
 */
export function ShareBars({ rows, label }: { rows: ShareBarRow[]; label: string }) {
  const max = Math.max(...rows.map((row) => row.value), 1);
  return (
    <ul className="space-y-0.5" aria-label={label}>
      {rows.map((row) => (
        <li
          key={row.key}
          className="grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_auto] items-center gap-3 py-1.5 text-sm sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto]"
        >
          <span className="truncate font-medium" title={row.label}>
            {row.label}
          </span>
          <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
            <span
              className="block h-full rounded-full bg-primary/80"
              style={{ width: `${row.value === 0 ? 0 : Math.max((row.value / max) * 100, 2)}%` }}
            />
          </span>
          <span className="whitespace-nowrap text-right tabular-nums">
            {formatCount(row.value)}
            <span className="ml-1.5 text-muted-foreground text-xs">{row.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
