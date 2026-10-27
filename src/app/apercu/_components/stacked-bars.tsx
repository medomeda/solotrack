import type { TagColor } from "@/mocks/types";

import { TAG_CLASSES } from "./tag-colors";

type StackedBarsProps = {
  readonly series: readonly string[];
  readonly colors: readonly TagColor[];
  readonly rows: readonly { week: string; values: readonly number[] }[];
  readonly ariaLabel: string;
};

const WIDTH = 640;
const HEIGHT = 220;
const PAD = { top: 8, right: 8, bottom: 26, left: 32 };

/** Histogramme empilé en SVG pur : aucune bibliothèque de graphiques, couleurs issues des jetons du thème. */
export function StackedBars({ series, colors, rows, ariaLabel }: StackedBarsProps) {
  const totals = rows.map((row) => row.values.reduce((sum, value) => sum + value, 0));
  const top = Math.ceil(Math.max(...totals) / 10) * 10;
  const plotWidth = WIDTH - PAD.left - PAD.right;
  const plotHeight = HEIGHT - PAD.top - PAD.bottom;
  const slot = plotWidth / rows.length;
  const barWidth = slot * 0.62;
  const ticks = [0, top / 2, top];
  const y = (value: number) => PAD.top + plotHeight - (value / top) * plotHeight;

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
              {tick}
            </text>
          </g>
        ))}
        {rows.map((row, index) => {
          const x = PAD.left + index * slot + (slot - barWidth) / 2;
          let acc = 0;
          return (
            <g key={row.week}>
              {row.values.map((value, seriesIndex) => {
                if (value === 0) return null;
                const yTop = y(acc + value);
                const height = y(acc) - yTop;
                acc += value;
                const color = colors[seriesIndex] ?? "ardoise";
                return (
                  <rect
                    key={series[seriesIndex]}
                    x={x}
                    y={yTop}
                    width={barWidth}
                    height={Math.max(height - 1, 0)}
                    rx={1.5}
                    className={TAG_CLASSES[color].fill}
                  >
                    <title>{`${row.week} · ${series[seriesIndex]} : ${value}`}</title>
                  </rect>
                );
              })}
              {index % 2 === 0 ? (
                <text
                  x={x + barWidth / 2}
                  y={HEIGHT - 8}
                  textAnchor="middle"
                  className="fill-muted-foreground text-[10px]"
                >
                  {row.week}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-muted-foreground text-xs">
        {series.map((name, index) => (
          <li key={name} className="flex items-center gap-1.5">
            <span aria-hidden className={`size-2 rounded-full ${TAG_CLASSES[colors[index] ?? "ardoise"].dot}`} />
            {name}
          </li>
        ))}
      </ul>
    </div>
  );
}
