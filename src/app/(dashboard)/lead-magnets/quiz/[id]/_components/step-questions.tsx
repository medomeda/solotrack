"use client";

import { useState } from "react";

import { ArrowDown, ArrowUp, CircleAlert, ListPlus, Plus, Trash2, X } from "lucide-react";

import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { moveItem, newAnswer, newQuestion } from "@/lib/quiz-builder";
import type { PublishIssue } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";
import { QUIZ_MAX_ANSWERS, QUIZ_MAX_QUESTIONS, type QuizContent } from "@/server/schemas/quiz-content";

const NO_PROFILE = "__aucun__";

type StepQuestionsProps = {
  content: QuizContent;
  update: (change: (content: QuizContent) => QuizContent) => void;
  isReadOnly: boolean;
  issues: readonly PublishIssue[];
  selectedQuestionId: string | null;
  onSelectQuestion: (id: string | null) => void;
  onGoToResults: () => void;
};

/** Étape 2 : questions ordonnées, réponses à choix unique, chacune rattachée à un profil. */
export function StepQuestions({
  content,
  update,
  isReadOnly,
  issues,
  selectedQuestionId,
  onSelectQuestion,
  onGoToResults,
}: StepQuestionsProps) {
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const questions = content.questions;
  const selectedIndex = questions.findIndex((question) => question.id === selectedQuestionId);
  const index = selectedIndex === -1 ? 0 : selectedIndex;
  const selected = questions[index] ?? null;
  const questionsWithIssues = new Set(issues.flatMap((issue) => (issue.questionId ? [issue.questionId] : [])));
  const canAddQuestion = !isReadOnly && questions.length < QUIZ_MAX_QUESTIONS;

  function addQuestion() {
    const question = newQuestion(crypto.randomUUID());
    // Deux réponses vides d'emblée : le minimum exigé à la publication
    question.answers = [newAnswer(crypto.randomUUID()), newAnswer(crypto.randomUUID())];
    update((current) => ({ ...current, questions: [...current.questions, question] }));
    onSelectQuestion(question.id);
  }

  function updateQuestion(
    questionId: string,
    change: (question: QuizContent["questions"][number]) => QuizContent["questions"][number],
  ) {
    update((current) => ({
      ...current,
      questions: current.questions.map((question) => (question.id === questionId ? change(question) : question)),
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

  if (questions.length === 0) {
    return (
      <Panel title="Questions" description="Une question à la fois pour la répondante, dans cet ordre">
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <ListPlus />
            </EmptyMedia>
            <EmptyTitle>Aucune question pour le moment</EmptyTitle>
            <EmptyDescription>
              Chaque question propose au moins deux réponses ; chaque réponse oriente vers un profil.
            </EmptyDescription>
          </EmptyHeader>
          {canAddQuestion ? (
            <EmptyContent>
              <Button type="button" className="cursor-pointer" onClick={addQuestion}>
                <Plus />
                Ajouter une question
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      </Panel>
    );
  }

  const selectedIssues = selected ? issues.filter((issue) => issue.questionId === selected.id) : [];

  return (
    <Panel
      title="Questions"
      description={`${questions.length} question${questions.length > 1 ? "s" : ""}, une à la fois pour la répondante. Choisissez-en une pour la modifier.`}
    >
      <div className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)]">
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
                      "flex min-w-0 flex-1 cursor-pointer items-start gap-2 border-l-2 px-2 py-3 text-left text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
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
                    <span className="flex flex-col justify-center">
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="cursor-pointer"
                        aria-label={`Monter la question ${position + 1}`}
                        disabled={position === 0}
                        onClick={() => moveQuestion(position, -1)}
                      >
                        <ArrowUp />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon-sm"
                        className="cursor-pointer"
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
            <Button type="button" variant="ghost" size="sm" className="cursor-pointer" onClick={addQuestion}>
              <Plus />
              Ajouter une question
            </Button>
          ) : null}
        </nav>

        {selected ? (
          <div className="min-w-0 space-y-5">
            <div className="grid gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <Label htmlFor="quiz-question-text">Question {index + 1}</Label>
                {!isReadOnly ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="cursor-pointer text-destructive hover:text-destructive"
                    onClick={() => setDeleteId(selected.id)}
                  >
                    <Trash2 />
                    Supprimer la question
                  </Button>
                ) : null}
              </div>
              <Textarea
                id="quiz-question-text"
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

            <fieldset className="space-y-2">
              <legend className="mb-2 font-medium text-sm">Réponses et profil associé</legend>
              {content.profiles.length === 0 ? (
                <p className="rounded-md bg-muted px-3 py-2 text-muted-foreground text-sm">
                  Aucun profil pour l'instant : créez vos profils à l'étape{" "}
                  <button
                    type="button"
                    className="cursor-pointer text-primary underline-offset-4 hover:underline"
                    onClick={onGoToResults}
                  >
                    Résultats
                  </button>{" "}
                  pour y rattacher les réponses.
                </p>
              ) : null}
              <ul className="space-y-2">
                {selected.answers.map((answer, answerIndex) => (
                  <li key={answer.id} className="flex flex-wrap items-center gap-2">
                    <span className="w-5 shrink-0 text-muted-foreground text-sm tabular-nums">{answerIndex + 1}</span>
                    <Input
                      aria-label={`Texte de la réponse ${answerIndex + 1}`}
                      value={answer.text}
                      onChange={(event) =>
                        updateQuestion(selected.id, (question) => ({
                          ...question,
                          answers: question.answers.map((candidate) =>
                            candidate.id === answer.id ? { ...candidate, text: event.target.value } : candidate,
                          ),
                        }))
                      }
                      maxLength={200}
                      disabled={isReadOnly}
                      placeholder="Texte de la réponse"
                      className="min-w-0 flex-1 basis-56 md:text-sm"
                    />
                    <Select
                      value={answer.profileId ?? NO_PROFILE}
                      disabled={isReadOnly}
                      onValueChange={(value) =>
                        updateQuestion(selected.id, (question) => ({
                          ...question,
                          answers: question.answers.map((candidate) =>
                            candidate.id === answer.id
                              ? { ...candidate, profileId: value === NO_PROFILE ? null : value }
                              : candidate,
                          ),
                        }))
                      }
                    >
                      <SelectTrigger
                        aria-label={`Profil de la réponse ${answerIndex + 1}`}
                        className={cn("w-44 cursor-pointer", answer.profileId === null && "text-muted-foreground")}
                      >
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={NO_PROFILE} className="cursor-pointer">
                          Aucun profil
                        </SelectItem>
                        {content.profiles.map((profile, profileIndex) => (
                          <SelectItem key={profile.id} value={profile.id} className="cursor-pointer">
                            {profile.name || `Profil ${profileIndex + 1}`}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    {!isReadOnly ? (
                      <span className="flex items-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon-sm"
                          className="cursor-pointer"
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
                          size="icon-sm"
                          className="cursor-pointer"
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
                          size="icon-sm"
                          className="cursor-pointer"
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
                  </li>
                ))}
              </ul>
              {!isReadOnly && selected.answers.length < QUIZ_MAX_ANSWERS ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="cursor-pointer"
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
              <p className="text-muted-foreground text-xs">
                Choix unique : chaque réponse choisie compte un point pour son profil ; le profil qui totalise le plus
                de réponses donne le résultat.
              </p>
            </fieldset>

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

      <DeleteConfirmationDialog
        open={deleteId !== null}
        onOpenChange={(open) => (open ? undefined : setDeleteId(null))}
        title="Supprimer cette question ?"
        description="La question et ses réponses seront retirées du brouillon. La version déjà publiée n'est pas modifiée tant que vous ne republiez pas."
        confirmLabel="Supprimer la question"
        onConfirm={confirmDelete}
      />
    </Panel>
  );
}
