import type { TagColor } from "@/mocks/types";

import { TAG_CLASSES } from "./tag-colors";

const numberFormat = new Intl.NumberFormat("fr-FR");

/** Étapes successives d'un entonnoir : barre proportionnelle à la première étape, part restante en pourcentage. */
export function StepBars({
  steps,
  color = "menthe",
}: {
  steps: readonly { label: string; value: number }[];
  color?: TagColor;
}) {
  const first = steps[0]?.value ?? 1;
  return (
    <ol className="space-y-3">
      {steps.map((step, index) => {
        const previous = steps[index - 1]?.value;
        return (
          <li
            key={step.label}
            className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_7.5rem] items-center gap-3 text-sm"
          >
            <span className="font-medium">{step.label}</span>
            <span className="h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
              <span
                className={`block h-full rounded-full ${TAG_CLASSES[color].dot}`}
                style={{ width: `${Math.max((step.value / first) * 100, 1.5)}%` }}
              />
            </span>
            <span className="text-right tabular-nums">
              {numberFormat.format(step.value)}
              {previous ? (
                <span className="ml-1.5 text-muted-foreground text-xs">
                  {Math.round((step.value / previous) * 100)} %
                </span>
              ) : null}
            </span>
          </li>
        );
      })}
    </ol>
  );
}
