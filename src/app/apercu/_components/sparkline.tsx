import type { TagColor } from "@/mocks/types";

import { TAG_CLASSES } from "./tag-colors";

/** Mini-courbe de tendance en SVG : aucun axe, la valeur est lue dans le texte voisin. */
export function Sparkline({
  values,
  color = "ardoise",
  label,
  width = 96,
  height = 28,
}: {
  values: readonly number[];
  color?: TagColor;
  label: string;
  width?: number;
  height?: number;
}) {
  const max = Math.max(...values, 1);
  const step = width / Math.max(values.length - 1, 1);
  const points = values.map((value, index) => [index * step, height - 3 - (value / max) * (height - 6)] as const);
  const path = points.map(([x, y], index) => `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`).join(" ");
  const last = points[points.length - 1];
  return (
    <svg viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label} className="h-7 w-24 shrink-0">
      <path
        d={path}
        fill="none"
        strokeWidth={1.75}
        strokeLinecap="round"
        strokeLinejoin="round"
        className={TAG_CLASSES[color].stroke}
      />
      {last ? <circle cx={last[0]} cy={last[1]} r={2.25} className={TAG_CLASSES[color].fill} /> : null}
    </svg>
  );
}
