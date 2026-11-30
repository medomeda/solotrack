"use client";

import { Minus, Plus } from "lucide-react";

import { Button } from "@/components/ui/button";
import { setAnswerScore } from "@/lib/quiz-builder";
import { cn } from "@/lib/utils";
import { QUIZ_MAX_ANSWER_POINTS, type QuizAnswer } from "@/server/schemas/quiz-content";

import { focusIds } from "./builder-ui";

type AnswerScoreEditorProps = {
  answer: QuizAnswer;
  answerNumber: number;
  isReadOnly: boolean;
  onChange: (answer: QuizAnswer) => void;
};

/**
 * Points d'une réponse au score global (0 à 10, mode « par plage de score ») : un seul compteur − / + avec saisie
 * directe, cibles de 44 px sur mobile. Les points par profil de la réponse restent intacts (jeu inactif).
 */
export function AnswerScoreEditor({ answer, answerNumber, isReadOnly, onChange }: AnswerScoreEditorProps) {
  const points = answer.points;
  const inputId = focusIds.answerScore(answer.id);
  return (
    <div
      className={cn(
        "flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-md border py-1 pr-1 pl-3 transition-colors",
        points > 0 ? "border-primary/40 bg-accent" : "bg-card",
      )}
    >
      <label htmlFor={inputId} className="min-w-0 py-2 text-sm">
        <span className={points > 0 ? "font-medium" : "text-muted-foreground"}>Points au score global</span>
        <span className="ml-1.5 text-muted-foreground text-xs">(0 à {QUIZ_MAX_ANSWER_POINTS})</span>
      </label>
      <span className="flex shrink-0 items-center">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 cursor-pointer sm:size-8"
          aria-label={`Retirer un point au score (réponse ${answerNumber})`}
          disabled={isReadOnly || points <= 0}
          onClick={() => onChange(setAnswerScore(answer, points - 1))}
        >
          <Minus />
        </Button>
        <input
          id={inputId}
          type="number"
          inputMode="numeric"
          min={0}
          max={QUIZ_MAX_ANSWER_POINTS}
          step={1}
          value={points}
          disabled={isReadOnly}
          aria-label={`Points au score global de la réponse ${answerNumber}`}
          onFocus={(event) => event.target.select()}
          onChange={(event) => {
            const value = Number.parseInt(event.target.value, 10);
            onChange(setAnswerScore(answer, Number.isNaN(value) ? 0 : value));
          }}
          className="h-11 w-10 appearance-none rounded-md bg-transparent text-center font-medium text-sm tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50 sm:h-8 [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
        />
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 cursor-pointer sm:size-8"
          aria-label={`Ajouter un point au score (réponse ${answerNumber})`}
          disabled={isReadOnly || points >= QUIZ_MAX_ANSWER_POINTS}
          onClick={() => onChange(setAnswerScore(answer, points + 1))}
        >
          <Plus />
        </Button>
      </span>
    </div>
  );
}
