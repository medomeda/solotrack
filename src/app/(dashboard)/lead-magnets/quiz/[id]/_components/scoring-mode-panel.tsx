"use client";

import { Panel } from "@/components/panel";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { setScoringMode } from "@/lib/quiz-builder";
import { cn } from "@/lib/utils";
import { QUIZ_SCORING_MODES, type QuizContent, type QuizScoringMode } from "@/server/schemas/quiz-content";

const MODE_COPY: Record<QuizScoringMode, { title: string; effect: string; example: string }> = {
  profiles: {
    title: "Points par profil",
    effect:
      "Chaque réponse donne des points à un ou plusieurs profils ; le profil qui totalise le plus de points donne le résultat.",
    example: "Idéal pour une typologie : « Quelle Bâtisseuse êtes-vous ? ».",
  },
  ranges: {
    title: "Par plage de score",
    effect:
      "Chaque réponse rapporte des points à un score global ; le résultat est le profil dont la plage de score contient le total.",
    example:
      "Idéal pour une évaluation de niveau : de 0 à 12, Débutante ; de 13 à 24, Intermédiaire. Le score peut être montré.",
  },
};

type ScoringModePanelProps = {
  content: QuizContent;
  update: (change: (content: QuizContent) => QuizContent) => void;
  isReadOnly: boolean;
};

/** Mode de calcul du résultat : deux cartes radio expliquées ; changer de mode ne supprime rien (ADR 006 §2). */
export function ScoringModePanel({ content, update, isReadOnly }: ScoringModePanelProps) {
  const mode = content.scoring.mode;
  return (
    <Panel title="Mode de calcul" description="Comment le résultat de la répondante est déterminé">
      <div className="space-y-3">
        <RadioGroup
          value={mode}
          onValueChange={(value) => {
            const next = QUIZ_SCORING_MODES.find((candidate) => candidate === value);
            if (next) update((current) => setScoringMode(current, next));
          }}
          disabled={isReadOnly}
          aria-label="Mode de calcul"
          className="grid gap-2 md:grid-cols-2"
        >
          {QUIZ_SCORING_MODES.map((candidate) => {
            const id = `scoring-mode-${candidate}`;
            const isChecked = mode === candidate;
            return (
              <Label
                key={candidate}
                htmlFor={id}
                className={cn(
                  "flex min-h-11 cursor-pointer items-start gap-3 rounded-lg border p-3 font-normal transition-colors hover:bg-muted/60",
                  isChecked && "border-primary bg-accent hover:bg-accent",
                  isReadOnly && "cursor-default",
                )}
              >
                <RadioGroupItem id={id} value={candidate} className="mt-0.5 cursor-pointer" />
                <span className="min-w-0 space-y-1">
                  <span className="block font-medium text-sm">
                    {MODE_COPY[candidate].title}
                    {candidate === "profiles" ? (
                      <span className="font-normal text-muted-foreground"> (par défaut)</span>
                    ) : null}
                  </span>
                  <span className="block text-muted-foreground text-xs leading-5">{MODE_COPY[candidate].effect}</span>
                  <span className="block text-muted-foreground text-xs leading-5">{MODE_COPY[candidate].example}</span>
                </span>
              </Label>
            );
          })}
        </RadioGroup>
        <p className="text-muted-foreground text-xs leading-5">
          Changer de mode ne supprime rien : les points par profil, les points au score global et les plages de score
          restent enregistrés chacun de leur côté. Seuls ceux du mode choisi servent au calcul ; vous les retrouvez en
          revenant au mode précédent.
        </p>
      </div>
    </Panel>
  );
}
