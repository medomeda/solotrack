import Link from "next/link";

import { ColorDot } from "@/components/color-dot";

import { contactsLabel, formatCount, percentOf } from "./dashboard-helpers";

export type DistributionRow = {
  key: string;
  label: string;
  count: number;
  /** Couleur saisie par l'utilisateur (Étape) ; absente = pas de pastille. */
  color?: string | null;
  /** Liste filtrée correspondante ; absente quand aucun filtre n'existe (ex. « Sans étape »). */
  href?: string | null;
};

/**
 * Répartition en barres horizontales proportionnelles au plus grand effectif.
 * La barre reste à la couleur du thème : la couleur d'une Étape n'est portée que par sa pastille (`ColorDot`).
 */
export function DistributionList({ rows, total, label }: { rows: DistributionRow[]; total: number; label: string }) {
  const max = Math.max(...rows.map((row) => row.count), 1);

  return (
    <ul className="-mx-2 space-y-0.5" aria-label={label}>
      {rows.map((row) => {
        const share = percentOf(row.count, total);
        const content = (
          <>
            <span className="flex min-w-0 items-center gap-2 font-medium">
              {row.color ? <ColorDot color={row.color} /> : null}
              <span className="truncate">{row.label}</span>
            </span>
            <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span
                className="block h-full rounded-full bg-primary/80"
                style={{ width: `${row.count === 0 ? 0 : Math.max((row.count / max) * 100, 2)}%` }}
              />
            </span>
            <span className="text-right tabular-nums">
              {formatCount(row.count)}
              <span className="ml-1.5 inline-block w-9 text-muted-foreground text-xs">{share} %</span>
            </span>
          </>
        );
        const gridClass =
          "grid grid-cols-[minmax(0,7.5rem)_minmax(0,1fr)_6rem] sm:grid-cols-[minmax(0,9rem)_minmax(0,1fr)_6.5rem] items-center gap-3 rounded-md px-2 py-1.5 text-sm";

        return (
          <li key={row.key}>
            {row.href ? (
              <Link
                href={row.href}
                aria-label={`${row.label} : ${contactsLabel(row.count)}, ${share} %. Voir la liste`}
                className={`${gridClass} cursor-pointer outline-none transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/50`}
              >
                {content}
              </Link>
            ) : (
              <div className={gridClass}>{content}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
