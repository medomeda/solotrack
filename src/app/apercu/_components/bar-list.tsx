import type { TagColor } from "@/mocks/types";

import { TAG_CLASSES } from "./tag-colors";

const numberFormat = new Intl.NumberFormat("fr-FR");

/** Liste de barres horizontales proportionnelles à la plus grande valeur : répartition par source, par réseau… */
export function BarList({
  items,
  unit = "",
}: {
  items: readonly { label: string; value: number; color: TagColor; detail?: string }[];
  unit?: string;
}) {
  const max = Math.max(...items.map((item) => item.value), 1);
  return (
    <ul className="space-y-3">
      {items.map((item) => (
        <li
          key={item.label}
          className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_6rem] items-center gap-3 text-sm"
        >
          <span className="font-medium">{item.label}</span>
          <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
            <span
              className={`block h-full rounded-full ${TAG_CLASSES[item.color].dot}`}
              style={{ width: `${(item.value / max) * 100}%` }}
            />
          </span>
          <span className="text-right tabular-nums">
            {numberFormat.format(item.value)}
            {unit}
            {item.detail ? <span className="ml-1.5 text-muted-foreground text-xs">{item.detail}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}
