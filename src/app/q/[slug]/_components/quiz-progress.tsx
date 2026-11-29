import type { BrandColorClasses as BrandTheme } from "@/lib/brand-colors";
import { cn } from "@/lib/utils";

type QuizProgressProps = { label: string; percent: number; theme: BrandTheme };

/** Barre de progression : libellé lisible (« Question 2 sur 5 ») doublé d'une barre à la couleur de marque. */
export function QuizProgress({ label, percent, theme }: QuizProgressProps) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-3 text-muted-foreground text-sm">
        <span>{label}</span>
        <span className="tabular-nums">{percent} %</span>
      </div>
      <div
        role="progressbar"
        aria-label="Progression du quiz"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        aria-valuetext={label}
        className={cn("h-1.5 w-full overflow-hidden rounded-full", theme.track)}
      >
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-200 ease-out motion-reduce:transition-none",
            theme.dot,
          )}
          style={{ width: `${percent}%` }}
        />
      </div>
    </div>
  );
}
