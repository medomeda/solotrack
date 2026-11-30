"use client";

import { useState } from "react";

import { ArrowDown, ArrowUp, CircleAlert, ListPlus, Plus, Trash2, X } from "lucide-react";

import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { moveItem, newAnswer, newQuestion } from "@/lib/quiz-builder";
import type { PublishIssue } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";
import {
  QUIZ_MAX_ANSWER_POINTS,
  QUIZ_MAX_ANSWERS,
  QUIZ_MAX_POINTS,
  QUIZ_MAX_QUESTIONS,
  type QuizAnswer,
  type QuizContent,
  type QuizQuestion,
} from "@/server/schemas/quiz-content";

import { AnswerPointsEditor } from "./answer-points-editor";
import { AnswerScoreEditor } from "./answer-score-editor";
import { focusIds, ICON_BUTTON_CLASS, plural, SMALL_BUTTON_CLASS } from "./builder-ui";
import { ProfilePotentialList } from "./profile-potential";
import { ScorePossible } from "./score-possible";

type StepQuestionsProps = {
  content: QuizContent;
  update: (change: (content: QuizContent) => QuizContent) => void;
  isReadOnly: boolean;
  issues: readonly PublishIssue[];
  selectedQuestionId: string | null;
  onSelectQuestion: (id: string | null) => void;
  onGoToProfiles: () => void;
};

/** Étape 3 : questions ordonnées, réponses à choix unique, chacune donnant 0 à 10 points à un ou plusieurs profils. */
export function StepQuestions({
  content,
  update,
  isReadOnly,
  issues,
  selectedQuestionId,
  onSelectQuestion,
  onGoToProfiles,
}: StepQuestionsProps) {
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const questions = content.questions;
  const selectedIndex = questions.findIndex((question) => question.id === selectedQuestionId);
  const index = selectedIndex === -1 ? 0 : selectedIndex;
  const selected = questions[index] ?? null;
  const questionsWithIssues = new Set(issues.flatMap((issue) => (issue.questionId ? [issue.questionId] : [])));
  const canAddQuestion = !isReadOnly && questions.length < QUIZ_MAX_QUESTIONS;
  const hasProfiles = content.profiles.length > 0;
  const isRanges = content.scoring.mode === "ranges";
  // Jeu de points du mode inactif : rien n'est perdu en basculant, l'interface le dit seulement s'il y en a un
  const allAnswers = content.questions.flatMap((question) => question.answers);
  const hasInactivePoints = isRanges
    ? allAnswers.some((answer) => answer.profilePoints.some((entry) => entry.points > 0))
    : allAnswers.some((answer) => answer.points > 0);

  function addQuestion() {
    const question = newQuestion(crypto.randomUUID());
    // Deux réponses vides d'emblée : le minimum exigé à la publication
    question.answers = [newAnswer(crypto.randomUUID()), newAnswer(crypto.randomUUID())];
    update((current) => ({ ...current, questions: [...current.questions, question] }));
    onSelectQuestion(question.id);
  }

  function updateQuestion(questionId: string, change: (question: QuizQuestion) => QuizQuestion) {
    update((current) => ({
      ...current,
      questions: current.questions.map((question) => (question.id === questionId ? change(question) : question)),
    }));
  }

  function updateAnswer(questionId: string, answerId: string, change: (answer: QuizAnswer) => QuizAnswer) {
    updateQuestion(questionId, (question) => ({
      ...question,
      answers: question.answers.map((answer) => (answer.id === answerId ? change(answer) : answer)),
    }));
  }

  function moveQuestion(position: number, delta: -1 | 1) {
    update((current) => ({ ...current, questions: moveItem(current.questions, position, delta) }));
  }

  function confirmDelete() {
    if (!deleteId) return;
    const position = questions.findIndex((question) => question.id === deleteId);
    const neighbour = questions[position + 1] ?? questions[position - 1] ?? null;
    update((current) => ({ ...current, questions: current.questions.filter((question) => question.id !== deleteId) }));
    onSelectQuestion(neighbour?.id ?? null);
    setDeleteId(null);
  }

  const noProfileNotice =
    hasProfiles || isRanges ? null : (
      <p className="rounded-md bg-muted px-3 py-2 text-muted-foreground text-sm">
        Aucun profil pour l'instant : créez d'abord vos profils à l'étape{" "}
        <button
          type="button"
          className="cursor-pointer text-primary underline-offset-4 hover:underline"
          onClick={onGoToProfiles}
        >
          Profils
        </button>{" "}
        pour donner des points aux réponses.
      </p>
    );

  let potentialPanel = null;
  if (isRanges) {
    potentialPanel = (
      <Panel title="Score possible" description="Recalculé à chaque point donné">
        <ScorePossible content={content} issues={issues} />
      </Panel>
    );
  } else if (hasProfiles) {
    potentialPanel = (
      <Panel title="Potentiel des profils" description="Recalculé à chaque point donné">
        <ProfilePotentialList content={content} isCompact />
      </Panel>
    );
  }

  if (questions.length === 0) {
    return (
      <div className="space-y-10">
        <Panel title="Questions" description="Une question à la fois pour la répondante, dans cet ordre">
          <div className="space-y-4">
            {noProfileNotice}
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <ListPlus />
                </EmptyMedia>
                <EmptyTitle>Aucune question pour le moment</EmptyTitle>
                <EmptyDescription>
                  {isRanges
                    ? "Chaque question propose au moins deux réponses ; chaque réponse rapporte des points au score global."
                    : "Chaque question propose au moins deux réponses ; chaque réponse donne des points aux profils."}
                </EmptyDescription>
              </EmptyHeader>
              {canAddQuestion ? (
                <EmptyContent>
                  <Button
                    id={focusIds.addQuestion}
                    type="button"
                    className="h-11 cursor-pointer sm:h-8"
                    onClick={addQuestion}
                  >
                    <Plus />
                    Ajouter une question
                  </Button>
                </EmptyContent>
              ) : null}
            </Empty>
          </div>
        </Panel>
        {potentialPanel}
      </div>
    );
  }

  const selectedIssues = selected ? issues.filter((issue) => issue.questionId === selected.id) : [];

  return (
    <div className="space-y-10">
      <Panel
        title="Questions"
        description={`${plural(questions.length, "question")}, une à la fois pour la répondante. Choisissez-en une pour la modifier.`}
      >
        <div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <nav aria-label="Questions du quiz" className="space-y-2">
            <ol className="divide-y border-y">
              {questions.map((question, position) => {
                const isSelected = question.id === selected?.id;
                return (
                  <li key={question.id} className="flex items-stretch">
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => onSelectQuestion(question.id)}
                      className={cn(
                        "flex min-h-11 min-w-0 flex-1 cursor-pointer items-start gap-2 border-l-2 px-2 py-3 text-left text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                        isSelected ? "border-l-primary bg-accent" : "border-l-transparent",
                      )}
                    >
                      <span className="w-5 shrink-0 text-muted-foreground tabular-nums">{position + 1}</span>
                      <span className="line-clamp-2 min-w-0 flex-1">
                        {question.text || <span className="text-muted-foreground">Question sans texte</span>}
                      </span>
                      {questionsWithIssues.has(question.id) ? (
                        <CircleAlert
                          className="mt-0.5 size-4 shrink-0 text-warning"
                          strokeWidth={1.75}
                          aria-label="À compléter"
                        />
                      ) : null}
                    </button>
                    {!isReadOnly ? (
                      <span className="flex items-center sm:flex-col sm:justify-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className={ICON_BUTTON_CLASS}
                          aria-label={`Monter la question ${position + 1}`}
                          disabled={position === 0}
                          onClick={() => moveQuestion(position, -1)}
                        >
                          <ArrowUp />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className={ICON_BUTTON_CLASS}
                          aria-label={`Descendre la question ${position + 1}`}
                          disabled={position === questions.length - 1}
                          onClick={() => moveQuestion(position, 1)}
                        >
                          <ArrowDown />
                        </Button>
                      </span>
                    ) : null}
                  </li>
                );
              })}
            </ol>
            {canAddQuestion ? (
              <Button
                id={focusIds.addQuestion}
                type="button"
                variant="ghost"
                size="sm"
                className={SMALL_BUTTON_CLASS}
                onClick={addQuestion}
              >
                <Plus />
                Ajouter une question
              </Button>
            ) : null}
          </nav>

          {selected ? (
            <div className="min-w-0 space-y-5">
              <div className="grid gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor={focusIds.questionText}>Question {index + 1}</Label>
                  {!isReadOnly ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className={cn(SMALL_BUTTON_CLASS, "text-destructive hover:text-destructive")}
                      onClick={() => setDeleteId(selected.id)}
                    >
                      <Trash2 />
                      Supprimer la question
                    </Button>
                  ) : null}
                </div>
                <Textarea
                  id={focusIds.questionText}
                  value={selected.text}
                  onChange={(event) =>
                    updateQuestion(selected.id, (question) => ({ ...question, text: event.target.value }))
                  }
                  maxLength={300}
                  rows={2}
                  disabled={isReadOnly}
                  placeholder="Ex. Quand une idée vous vient, que faites-vous en premier ?"
                  className="md:text-sm"
                />
              </div>

              <section aria-labelledby="answers-heading" className="space-y-3">
                <div className="space-y-1">
                  <h4 id="answers-heading" className="font-medium text-sm">
                    {isRanges ? "Réponses et points au score global" : "Réponses et points par profil"}
                  </h4>
                  {isRanges ? (
                    <>
                      <p className="text-muted-foreground text-xs">
                        Choix unique. Chaque réponse rapporte de 0 à {QUIZ_MAX_ANSWER_POINTS} points au score global ; à
                        la fin, le profil dont la plage de score contient le total donne le résultat.
                      </p>
                      {hasInactivePoints ? (
                        <p className="text-muted-foreground text-xs">
                          Mode « Par plage de score » : vos points par profil sont conservés, sans effet ; ils servent
                          de nouveau si vous revenez au mode « Points par profil ».
                        </p>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <p className="text-muted-foreground text-xs">
                        Choix unique. Chaque réponse donne de 0 à {QUIZ_MAX_POINTS} points à un ou plusieurs profils ; à
                        la fin, le profil au plus haut total donne le résultat.
                      </p>
                      {hasInactivePoints ? (
                        <p className="text-muted-foreground text-xs">
                          Mode « Points par profil » : vos points au score global (mode « Par plage de score ») sont
                          conservés, sans effet.
                        </p>
                      ) : null}
                    </>
                  )}
                </div>
                {noProfileNotice}
                <ol className="space-y-3">
                  {selected.answers.map((answer, answerIndex) => (
                    <li key={answer.id} className="space-y-3 rounded-lg border p-3">
                      <div className="flex items-center gap-2">
                        <span className="w-5 shrink-0 text-muted-foreground text-sm tabular-nums">
                          {answerIndex + 1}
                        </span>
                        <Input
                          id={focusIds.answerText(answer.id)}
                          aria-label={`Texte de la réponse ${answerIndex + 1}`}
                          value={answer.text}
                          onChange={(event) =>
                            updateAnswer(selected.id, answer.id, (current) => ({
                              ...current,
                              text: event.target.value,
                            }))
                          }
                          maxLength={200}
                          disabled={isReadOnly}
                          placeholder="Texte de la réponse"
                          className="h-11 min-w-0 flex-1 sm:h-8 md:text-sm"
                        />
                        {!isReadOnly ? (
                          <span className="flex shrink-0 items-center">
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className={cn(ICON_BUTTON_CLASS, "max-sm:hidden")}
                              aria-label={`Monter la réponse ${answerIndex + 1}`}
                              disabled={answerIndex === 0}
                              onClick={() =>
                                updateQuestion(selected.id, (question) => ({
                                  ...question,
                                  answers: moveItem(question.answers, answerIndex, -1),
                                }))
                              }
                            >
                              <ArrowUp />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className={cn(ICON_BUTTON_CLASS, "max-sm:hidden")}
                              aria-label={`Descendre la réponse ${answerIndex + 1}`}
                              disabled={answerIndex === selected.answers.length - 1}
                              onClick={() =>
                                updateQuestion(selected.id, (question) => ({
                                  ...question,
                                  answers: moveItem(question.answers, answerIndex, 1),
                                }))
                              }
                            >
                              <ArrowDown />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              className={cn(ICON_BUTTON_CLASS, "text-muted-foreground hover:text-destructive")}
                              aria-label={`Supprimer la réponse ${answerIndex + 1}`}
                              onClick={() =>
                                updateQuestion(selected.id, (question) => ({
                                  ...question,
                                  answers: question.answers.filter((candidate) => candidate.id !== answer.id),
                                }))
                              }
                            >
                              <X />
                            </Button>
                          </span>
                        ) : null}
                      </div>
                      {isRanges ? (
                        <AnswerScoreEditor
                          answer={answer}
                          answerNumber={answerIndex + 1}
                          isReadOnly={isReadOnly}
                          onChange={(next) => updateAnswer(selected.id, answer.id, () => next)}
                        />
                      ) : null}
                      {!isRanges && hasProfiles ? (
                        <AnswerPointsEditor
                          answer={answer}
                          answerNumber={answerIndex + 1}
                          profiles={content.profiles}
                          isReadOnly={isReadOnly}
                          onChange={(next) => updateAnswer(selected.id, answer.id, () => next)}
                        />
                      ) : null}
                      {!isReadOnly && selected.answers.length > 1 ? (
                        // Sur mobile, le réordonnancement passe sous la réponse (cibles de 44 px, sans tasser la saisie)
                        <span className="flex gap-1 sm:hidden">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-11 cursor-pointer"
                            disabled={answerIndex === 0}
                            onClick={() =>
                              updateQuestion(selected.id, (question) => ({
                                ...question,
                                answers: moveItem(question.answers, answerIndex, -1),
                              }))
                            }
                          >
                            <ArrowUp />
                            Monter
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-11 cursor-pointer"
                            disabled={answerIndex === selected.answers.length - 1}
                            onClick={() =>
                              updateQuestion(selected.id, (question) => ({
                                ...question,
                                answers: moveItem(question.answers, answerIndex, 1),
                              }))
                            }
                          >
                            <ArrowDown />
                            Descendre
                          </Button>
                        </span>
                      ) : null}
                    </li>
                  ))}
                </ol>
                {!isReadOnly && selected.answers.length < QUIZ_MAX_ANSWERS ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className={SMALL_BUTTON_CLASS}
                    onClick={() =>
                      updateQuestion(selected.id, (question) => ({
                        ...question,
                        answers: [...question.answers, newAnswer(crypto.randomUUID())],
                      }))
                    }
                  >
                    <Plus />
                    Ajouter une réponse
                  </Button>
                ) : null}
              </section>

              {selectedIssues.length > 0 ? (
                <ul className="space-y-1 rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning">
                  {selectedIssues.map((issue) => (
                    <li key={`${issue.code}-${issue.answerId ?? ""}`}>{issue.message}</li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </div>
      </Panel>

      {potentialPanel}

      <DeleteConfirmationDialog
        open={deleteId !== null}
        onOpenChange={(open) => (open ? undefined : setDeleteId(null))}
        title="Supprimer cette question ?"
        description="La question, ses réponses et leurs points seront retirés du brouillon. La version déjà publiée n'est pas modifiée tant que vous ne republiez pas."
        confirmLabel="Supprimer la question"
        onConfirm={confirmDelete}
      />
    </div>
  );
}
