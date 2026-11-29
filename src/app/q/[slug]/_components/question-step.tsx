"use client";

import type { RefObject } from "react";

import { ArrowLeft, ArrowRight, CircleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { BrandColorClasses as BrandTheme } from "@/lib/brand-colors";
import type { PublicQuizContent } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";

type Question = PublicQuizContent["questions"][number];

type QuestionStepProps = {
  question: Question;
  selectedAnswerId: string | undefined;
  isLast: boolean;
  /** Libellé du bouton de la dernière question (« Continuer » vers la capture, « Voir mon résultat » sinon). */
  lastLabel: string;
  error: string | null;
  /** Fin du quiz en cours d'envoi (modes « après le résultat » : la dernière question envoie directement). */
  isSubmitting?: boolean;
  /** Erreur d'envoi de la fin du quiz ; les réponses restent en place. */
  submitError?: string | null;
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
  lastLabel,
  error,
  isSubmitting = false,
  submitError = null,
  theme,
  headingRef,
  onSelect,
  onNext,
  onBack,
}: QuestionStepProps) {
  const errorId = `${question.id}-erreur`;
  const nextLabel = isLast ? lastLabel : "Suivant";
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        if (!isSubmitting) onNext();
      }}
      aria-busy={isSubmitting}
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
                  disabled={isSubmitting}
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

      {submitError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-lg border border-error/30 bg-error-subtle px-4 py-3 text-error text-sm"
        >
          <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          <p>{submitError} Vos réponses sont conservées.</p>
        </div>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <Button
          type="button"
          variant="ghost"
          className="h-12 cursor-pointer px-3 text-base"
          disabled={isSubmitting}
          onClick={onBack}
        >
          <ArrowLeft aria-hidden />
          Précédent
        </Button>
        <Button type="submit" className={cn("h-12 cursor-pointer px-5 text-base", theme.solid)} disabled={isSubmitting}>
          {isSubmitting ? <Spinner /> : null}
          {isSubmitting ? "Analyse…" : nextLabel}
          {isSubmitting ? null : <ArrowRight aria-hidden />}
        </Button>
      </div>
      <p aria-live="polite" className="sr-only">
        {isSubmitting ? "Analyse de vos réponses en cours" : ""}
      </p>
    </form>
  );
}
