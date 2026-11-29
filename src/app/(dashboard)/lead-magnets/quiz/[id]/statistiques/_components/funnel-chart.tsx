import { type FunnelStep, formatCount, formatRate } from "./stats-helpers";

const ROW_HEIGHT = 40;
const BAR_HEIGHT = 16;

/**
 * Entonnoir en SVG (barres horizontales au jeton `primary`, comme le tableau de bord), largeur proportionnelle aux
 * visites. Les chiffres sont en texte à côté : la figure reste lisible sans la couleur.
 */
export function FunnelChart({ steps }: { steps: FunnelStep[] }) {
  const max = Math.max(...steps.map((step) => step.value), 1);
  const height = steps.length * ROW_HEIGHT;
  return (
    <figure className="space-y-2">
      <ol aria-label="Du visiteur au contact capturé" className="sr-only">
        {steps.map((step) => (
          <li key={step.label}>
            {step.label} : {formatCount(step.value)}
            {step.ofPrevious === null ? "" : `, ${formatRate(step.ofPrevious)} de l'étape précédente`}
          </li>
        ))}
      </ol>
      <div aria-hidden className="grid grid-cols-[8.5rem_minmax(0,1fr)_6.5rem] items-stretch gap-3 text-sm">
        <div className="flex flex-col">
          {steps.map((step) => (
            <span key={step.label} className="flex items-center font-medium" style={{ height: ROW_HEIGHT }}>
              {step.label}
            </span>
          ))}
        </div>
        <svg
          aria-hidden="true"
          viewBox={`0 0 100 ${height}`}
          preserveAspectRatio="none"
          className="h-full w-full"
          style={{ height }}
        >
          {steps.map((step, index) => {
            const y = index * ROW_HEIGHT + (ROW_HEIGHT - BAR_HEIGHT) / 2;
            const width = step.value === 0 ? 0 : Math.max((step.value / max) * 100, 1.5);
            return (
              <g key={step.label}>
                <rect x={0} y={y} width={100} height={BAR_HEIGHT} rx={2} className="fill-muted" />
                <rect x={0} y={y} width={width} height={BAR_HEIGHT} rx={2} className="fill-primary/80" />
              </g>
            );
          })}
        </svg>
        <div className="flex flex-col">
          {steps.map((step) => (
            <span
              key={step.label}
              className="flex items-center justify-end gap-1.5 tabular-nums"
              style={{ height: ROW_HEIGHT }}
            >
              {formatCount(step.value)}
              {step.ofPrevious !== null ? (
                <span className="inline-block w-9 text-muted-foreground text-xs">{formatRate(step.ofPrevious)}</span>
              ) : (
                <span className="inline-block w-9" />
              )}
            </span>
          ))}
        </div>
      </div>
    </figure>
  );
}
