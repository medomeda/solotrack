"use client";

import { Minus, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { answerPointsFor, setAnswerPoints } from "@/lib/quiz-builder";
import { cn } from "@/lib/utils";
import { QUIZ_MAX_POINTS, type QuizAnswer, type QuizProfile } from "@/server/schemas/quiz-content";

import { focusIds } from "./builder-ui";

type AnswerPointsEditorProps = {
  answer: QuizAnswer;
  answerNumber: number;
  profiles: readonly QuizProfile[];
  isReadOnly: boolean;
  onChange: (answer: QuizAnswer) => void;
};

/**
 * Points donnés par une réponse à chaque profil (0 à 10) : une pastille par profil avec un compteur − / + et une
 * saisie directe (flèches du clavier comprises). Le total de la réponse est rappelé ; zéro point est signalé.
 */
export function AnswerPointsEditor({ answer, answerNumber, profiles, isReadOnly, onChange }: AnswerPointsEditorProps) {
  const knownIds = new Set(profiles.map((profile) => profile.id));
  const total = answer.profilePoints
    .filter((entry) => knownIds.has(entry.profileId))
    .reduce((sum, entry) => sum + entry.points, 0);
  const hasOrphans = answer.profilePoints.some((entry) => !knownIds.has(entry.profileId));

  function set(profileId: string, points: number) {
    onChange(setAnswerPoints(answer, profileId, points));
  }

  return (
    <fieldset
      id={focusIds.answerPoints(answer.id)}
      tabIndex={-1}
      className="@container scroll-mt-24 space-y-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <legend className="sr-only">Points de la réponse {answerNumber} par profil</legend>
      <ul className="grid gap-2 @lg:grid-cols-2">
        {profiles.map((profile, index) => {
          const name = profile.name.trim() || `Profil ${index + 1}`;
          const points = answerPointsFor(answer, profile.id);
          const inputId = `points-${answer.id}-${profile.id}`;
          return (
            <li
              key={profile.id}
              className={cn(
                "flex items-center justify-between gap-2 rounded-md border py-1 pr-1 pl-3 transition-colors",
                points > 0 ? "border-primary/40 bg-accent" : "bg-card",
              )}
            >
              <label
                htmlFor={inputId}
                className={cn("min-w-0 flex-1 truncate text-sm", points > 0 ? "font-medium" : "text-muted-foreground")}
              >
                {name}
              </label>
              <span className="flex shrink-0 items-center">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 cursor-pointer sm:size-8"
                  aria-label={`Retirer un point à ${name} (réponse ${answerNumber})`}
                  disabled={isReadOnly || points <= 0}
                  onClick={() => set(profile.id, points - 1)}
                >
                  <Minus />
                </Button>
                <input
                  id={inputId}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={QUIZ_MAX_POINTS}
                  step={1}
                  value={points}
                  disabled={isReadOnly}
                  aria-label={`Points de la réponse ${answerNumber} pour ${name}`}
                  onFocus={(event) => event.target.select()}
                  onChange={(event) => {
                    const value = Number.parseInt(event.target.value, 10);
                    set(profile.id, Number.isNaN(value) ? 0 : value);
                  }}
                  className="h-11 w-9 appearance-none rounded-md bg-transparent text-center font-medium text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:h-8 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-11 cursor-pointer sm:size-8"
                  aria-label={`Ajouter un point à ${name} (réponse ${answerNumber})`}
                  disabled={isReadOnly || points >= QUIZ_MAX_POINTS}
                  onClick={() => set(profile.id, points + 1)}
                >
                  <Plus />
                </Button>
              </span>
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <p className={total === 0 ? "text-warning" : "text-muted-foreground"} aria-live="polite">
          {total === 0
            ? "Aucun point : donnez au moins un point à un profil."
            : `Total de la réponse : ${total} ${total > 1 ? "points" : "point"}`}
        </p>
        {hasOrphans && !isReadOnly ? (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-11 cursor-pointer text-warning sm:h-7"
            onClick={() =>
              onChange({
                ...answer,
                profilePoints: answer.profilePoints.filter((entry) => knownIds.has(entry.profileId)),
              })
            }
          >
            Retirer les points d'un profil supprimé
          </Button>
        ) : null}
      </div>
    </fieldset>
  );
}
