"use client";

import { useState } from "react";

import { GripVertical, Plus } from "lucide-react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { QUIZ_PROFILES, QUIZ_QUESTIONS } from "@/mocks/lead-magnets";

import { MockButton } from "../../../_components/mock-button";
import { TagPill } from "../../../_components/tag-pill";

const PROFILE_COLOR = Object.fromEntries(QUIZ_PROFILES.map((profile) => [profile.name, profile.color]));

export function QuizBuilder() {
  const [selectedId, setSelectedId] = useState(QUIZ_QUESTIONS[0]?.id);
  const selected = QUIZ_QUESTIONS.find((question) => question.id === selectedId) ?? QUIZ_QUESTIONS[0];
  if (!selected) return null;

  return (
    <div className="grid gap-8 lg:grid-cols-[18rem_minmax(0,1fr)]">
      <nav aria-label="Questions du quiz">
        <ol className="divide-y border-y">
          {QUIZ_QUESTIONS.map((question, index) => {
            const isSelected = question.id === selected.id;
            return (
              <li key={question.id}>
                <button
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() => setSelectedId(question.id)}
                  className={cn(
                    "flex w-full cursor-pointer items-start gap-2 border-l-2 px-2 py-3 text-left text-sm transition-colors hover:bg-muted",
                    isSelected ? "border-l-primary bg-accent" : "border-l-transparent",
                  )}
                >
                  <GripVertical
                    className="mt-0.5 size-4 shrink-0 text-muted-foreground"
                    strokeWidth={1.75}
                    aria-hidden
                  />
                  <span className="w-5 shrink-0 text-muted-foreground tabular-nums">{index + 1}</span>
                  <span className="line-clamp-2 min-w-0">{question.text}</span>
                </button>
              </li>
            );
          })}
        </ol>
        <MockButton variant="ghost" size="sm" className="mt-2" message="Aperçu : ajoutera une question au quiz.">
          <Plus className="size-4" strokeWidth={1.75} />
          Ajouter une question
        </MockButton>
      </nav>

      <div className="min-w-0 space-y-5">
        <div className="space-y-1.5">
          <Label htmlFor="quiz-question">Question {QUIZ_QUESTIONS.findIndex((q) => q.id === selected.id) + 1}</Label>
          <Input id="quiz-question" key={selected.id} defaultValue={selected.text} />
        </div>
        <div className="space-y-2">
          <p className="font-medium text-sm">Réponses et profil associé</p>
          <ul className="space-y-2">
            {selected.answers.map((answer) => (
              <li key={answer.text} className="flex flex-wrap items-center gap-2">
                <Input
                  aria-label="Texte de la réponse"
                  key={`${selected.id}-${answer.text}`}
                  defaultValue={answer.text}
                  className="min-w-0 flex-1 basis-64"
                />
                <TagPill color={PROFILE_COLOR[answer.profile] ?? "ardoise"} label={answer.profile} />
              </li>
            ))}
          </ul>
          <p className="text-muted-foreground text-xs">
            Chaque réponse ajoute des points au profil indiqué ; le profil dominant donne le résultat affiché.
          </p>
        </div>
      </div>
    </div>
  );
}
