import type { BrandColorClasses } from "@/lib/brand-colors";
import { cn } from "@/lib/utils";

type QuizScoreProps = {
  total: number;
  max: number;
  theme: BrandColorClasses;
  /** Libellé complémentaire discret (aperçu du constructeur : « Exemple »). */
  note?: string;
  className?: string;
};

/**
 * « Votre score 24 / 40 » (mode « par plage de score », ADR 006) : chiffres tabulaires, jauge aux couleurs du profil de
 * marque. La jauge est décorative ; la valeur est lue « 24 sur 40 » par les lecteurs d'écran.
 */
export function QuizScore({ total, max, theme, note, className }: QuizScoreProps) {
  const share = max > 0 ? Math.min(Math.max(total / max, 0), 1) : 0;
  return (
    <div className={cn("space-y-2", className)}>
      <p className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
        <span className="font-medium text-muted-foreground text-sm">Votre score</span>
        <span aria-hidden className="font-heading font-semibold text-3xl lining-nums tabular-nums leading-9">
          {total} / {max}
        </span>
        <span className="sr-only">
          {total} sur {max}
        </span>
        {note ? <span className="text-muted-foreground text-xs">{note}</span> : null}
      </p>
      <div aria-hidden className={cn("h-1.5 max-w-xs overflow-hidden rounded-full", theme.track)}>
        <div className={cn("h-full rounded-full", theme.dot)} style={{ width: `${share * 100}%` }} />
      </div>
    </div>
  );
}
