const WIDTH = 640;
const HEIGHT = 200;
const PAD = { top: 10, right: 12, bottom: 24, left: 36 };

type LineSeries = {
  readonly name: string;
  readonly values: readonly number[];
  readonly strokeClass: string;
  readonly dotClass: string;
  readonly legendClass: string;
};

/** Courbes sur une échelle commune, en SVG pur ; couleurs = jetons du thème passés par l'appelant. */
export function LineChart({
  series,
  labels,
  max,
  unit = "%",
  ariaLabel,
}: {
  series: readonly LineSeries[];
  labels: readonly string[];
  max: number;
  unit?: string;
  ariaLabel: string;
}) {
  const plotWidth = WIDTH - PAD.left - PAD.right;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const count = labels.length;
  const x = (index: number) => PAD.left + (index / Math.max(count - 1, 1)) * plotWidth;
  const y = (value: number) => PAD.top + plotHeight - (value / max) * plotHeight;
  const ticks = [0, max / 2, max];

  return (
    <div className="space-y-3">
      <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} role="img" aria-label={ariaLabel} className="h-auto w-full">
        {ticks.map((tick) => (
          <g key={tick}>
            <line x1={PAD.left} x2={WIDTH - PAD.right} y1={y(tick)} y2={y(tick)} className="stroke-border" />
            <text
              x={PAD.left - 6}
              y={y(tick) + 4}
              textAnchor="end"
              className="fill-muted-foreground text-[11px] tabular-nums"
            >
              {tick} {unit}
            </text>
          </g>
        ))}
        {labels.map((label, index) =>
          index % 2 === 0 ? (
            <text
              key={label}
              x={x(index)}
              y={HEIGHT - 6}
              textAnchor="middle"
              className="fill-muted-foreground text-[10px]"
            >
              {label}
            </text>
          ) : null,
        )}
        {series.map((line) => {
          const path = line.values
            .map((value, index) => `${index === 0 ? "M" : "L"}${x(index).toFixed(1)} ${y(value).toFixed(1)}`)
            .join(" ");
          const lastIndex = line.values.length - 1;
          const last = line.values[lastIndex] ?? 0;
          return (
            <g key={line.name}>
              <path
                d={path}
                fill="none"
                strokeWidth={2}
                strokeLinecap="round"
                strokeLinejoin="round"
                className={line.strokeClass}
              />
              <circle cx={x(lastIndex)} cy={y(last)} r={3} className={line.dotClass} />
            </g>
          );
        })}
      </svg>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground text-xs">
        {series.map((line) => (
          <li key={line.name} className="flex items-center gap-1.5">
            <span aria-hidden className={`h-0.5 w-4 rounded-full ${line.legendClass}`} />
            {line.name}
          </li>
        ))}
      </ul>
    </div>
  );
}
