"use client";

import type { RefObject } from "react";

import { ArrowLeft, ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { BrandColorClasses as BrandTheme } from "@/lib/brand-colors";
import type { PublicQuizContent } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";

type Question = PublicQuizContent["questions"][number];

type QuestionStepProps = {
  question: Question;
  selectedAnswerId: string | undefined;
  isLast: boolean;
  error: string | null;
  theme: BrandTheme;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onSelect: (answerId: string) => void;
  onNext: () => void;
  onBack: () => void;
};

/** Une question à la fois, choix unique : boutons radio natifs (clavier et lecteurs d'écran) habillés en cartes. */
export function QuestionStep({
  question,
  selectedAnswerId,
  isLast,
  error,
  theme,
  headingRef,
  onSelect,
  onNext,
  onBack,
}: QuestionStepProps) {
  const errorId = `${question.id}-erreur`;
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onNext();
      }}
      className="space-y-8"
    >
      <fieldset aria-describedby={error ? errorId : undefined} className="space-y-5">
        <legend className="contents">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="whitespace-pre-line font-heading font-semibold text-2xl leading-8 outline-none sm:text-3xl sm:leading-9"
          >
            {question.text}
          </h1>
        </legend>
        <div className="space-y-3">
          {question.answers.map((answer) => {
            const isChecked = answer.id === selectedAnswerId;
            return (
              <label
                key={answer.id}
                className={cn(
                  "flex min-h-14 cursor-pointer items-center gap-3 rounded-lg border bg-card px-4 py-3 text-base leading-6 transition-colors duration-100 has-focus-visible:ring-3 has-focus-visible:ring-ring/50 motion-reduce:transition-none",
                  isChecked ? cn(theme.border, theme.softBg) : "hover:bg-muted",
                )}
              >
                <input
                  type="radio"
                  name={question.id}
                  value={answer.id}
                  checked={isChecked}
                  onChange={() => onSelect(answer.id)}
                  className="sr-only"
                />
                <span
                  aria-hidden
                  className={cn(
                    "flex size-5 shrink-0 items-center justify-center rounded-full border-2 border-input",
                    isChecked && theme.border,
                  )}
                >
                  {isChecked ? <span className={cn("size-2.5 rounded-full", theme.dot)} /> : null}
                </span>
                <span className="min-w-0 whitespace-pre-line break-words">{answer.text}</span>
              </label>
            );
          })}
        </div>
        {error ? (
          <p id={errorId} role="alert" className="text-destructive text-sm">
            {error}
          </p>
        ) : null}
      </fieldset>

      <div className="flex items-center justify-between gap-3">
        <Button type="button" variant="ghost" className="h-12 cursor-pointer px-3 text-base" onClick={onBack}>
          <ArrowLeft aria-hidden />
          Précédent
        </Button>
        <Button type="submit" className={cn("h-12 cursor-pointer px-5 text-base", theme.solid)}>
          {isLast ? "Continuer" : "Suivant"}
          <ArrowRight aria-hidden />
        </Button>
      </div>
    </form>
  );
}
