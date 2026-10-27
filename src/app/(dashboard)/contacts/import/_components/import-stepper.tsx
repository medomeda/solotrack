import { Check } from "lucide-react";

import { cn } from "@/lib/utils";

const STEPS = ["Fichier", "Colonnes", "Aperçu"] as const;

/** Indicateur des 3 étapes de l'assistant. `current` va de 0 à 2 ; au-delà, toutes les étapes sont terminées. */
export function ImportStepper({ current }: { current: number }) {
  return (
    <ol className="flex flex-wrap items-center gap-x-6 gap-y-2" aria-label="Étapes de l'import">
      {STEPS.map((label, index) => {
        const isDone = index < current;
        const isCurrent = index === current;
        let stateLabel = " (à venir)";
        if (isDone) stateLabel = " (terminée)";
        else if (isCurrent) stateLabel = " (en cours)";
        return (
          <li key={label} className="flex items-center gap-2 text-sm" aria-current={isCurrent ? "step" : undefined}>
            <span
              className={cn(
                "flex size-6 items-center justify-center rounded-full border text-xs font-medium",
                isDone && "border-primary bg-primary text-primary-foreground",
                isCurrent && "border-primary text-primary",
                !(isDone || isCurrent) && "text-muted-foreground",
              )}
              aria-hidden="true"
            >
              {isDone ? <Check className="size-3.5" /> : index + 1}
            </span>
            <span className={cn(isCurrent ? "font-medium" : "text-muted-foreground")}>
              {label}
              <span className="sr-only">{stateLabel}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
