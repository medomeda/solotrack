import { CalendarCheck, Check, Lock } from "lucide-react";

import { Button } from "@/components/ui/button";
import { QUIZ_RESULT } from "@/mocks/lead-magnets";

/** Ce que voit la personne à la fin du quiz : 70 % offerts, 30 % réservés à l'accompagnement. */
export function QuizResultPreview() {
  return (
    <div className="overflow-hidden rounded-lg border">
      <div className="space-y-4 p-5">
        <p className="text-muted-foreground text-xs">Votre profil dominant</p>
        <h4 className="font-heading font-semibold text-2xl leading-8">{QUIZ_RESULT.profile}</h4>
        <p className="text-sm leading-6">{QUIZ_RESULT.free.summary}</p>
        <ul className="space-y-1.5 text-sm">
          {QUIZ_RESULT.free.strengths.map((strength) => (
            <li key={strength} className="flex items-center gap-2">
              <Check className="size-4 shrink-0 text-success" strokeWidth={1.75} aria-hidden />
              {strength}
            </li>
          ))}
        </ul>
        <div className="rounded-md bg-muted p-3 text-sm">
          <span className="font-medium">Un exercice pour cette semaine. </span>
          {QUIZ_RESULT.free.exercise}
        </div>
      </div>
      <div className="space-y-3 border-t border-dashed bg-accent/60 p-5">
        <p className="flex items-center gap-1.5 font-medium text-sm">
          <Lock className="size-4" strokeWidth={1.75} aria-hidden />
          {QUIZ_RESULT.locked.title}
        </p>
        <p className="text-muted-foreground text-sm">{QUIZ_RESULT.locked.teaser}</p>
        <Button type="button" tabIndex={-1} className="pointer-events-none">
          <CalendarCheck className="size-4" strokeWidth={1.75} />
          Réserver un appel découverte
        </Button>
      </div>
    </div>
  );
}
