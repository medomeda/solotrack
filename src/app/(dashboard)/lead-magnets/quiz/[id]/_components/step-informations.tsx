"use client";

import { Check, CircleAlert, Lock } from "lucide-react";

import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { QUIZ_SLUG_MAX_LENGTH, QUIZ_TITLE_MAX_LENGTH } from "@/db/constants";

export type SlugCheck =
  | { kind: "idle" }
  | { kind: "checking"; slug: string }
  | { kind: "available"; slug: string }
  | { kind: "taken"; slug: string }
  | { kind: "invalid"; slug: string; message: string }
  | { kind: "error"; slug: string };

type StepInformationsProps = {
  title: string;
  introduction: string;
  slug: string;
  slugCheck: SlugCheck;
  isSlugLocked: boolean;
  isSlugAuto: boolean;
  origin: string;
  isReadOnly: boolean;
  onTitleChange: (value: string) => void;
  onIntroductionChange: (value: string) => void;
  onSlugChange: (value: string) => void;
  onSlugReset: () => void;
};

/** Étape 1 : titre, introduction, adresse publique (proposée depuis le titre, unique, figée après publication). */
export function StepInformations(props: StepInformationsProps) {
  const { slugCheck, isSlugLocked, isReadOnly } = props;
  const slugMessageId = "quiz-slug-message";
  const isSlugError = slugCheck.kind === "taken" || slugCheck.kind === "invalid";

  return (
    <Panel title="Informations" description="Ce que la répondante voit en ouvrant le lien">
      <div className="space-y-6">
        <div className="grid gap-1.5">
          <Label htmlFor="quiz-title">Titre du quiz</Label>
          <Input
            id="quiz-title"
            value={props.title}
            onChange={(event) => props.onTitleChange(event.target.value)}
            maxLength={QUIZ_TITLE_MAX_LENGTH}
            disabled={isReadOnly}
            autoComplete="off"
            placeholder="Ex. Talent Impact"
            className="md:text-sm"
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="quiz-introduction">Texte d'introduction</Label>
          <Textarea
            id="quiz-introduction"
            value={props.introduction}
            onChange={(event) => props.onIntroductionChange(event.target.value)}
            maxLength={2000}
            rows={5}
            disabled={isReadOnly}
            placeholder="Quelques lignes pour donner envie de commencer : ce que la répondante va découvrir, combien de temps cela prend."
            className="md:text-sm"
          />
        </div>

        <div className="grid gap-1.5">
          <Label htmlFor="quiz-slug">Adresse publique</Label>
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex min-w-0 flex-1 basis-72 items-center rounded-md border border-input bg-background focus-within:ring-2 focus-within:ring-ring">
              <span className="shrink-0 border-r py-2 pr-2 pl-3 text-muted-foreground text-sm">
                {props.origin.replace(/^https?:\/\//, "")}/q/
              </span>
              <input
                id="quiz-slug"
                value={props.slug}
                onChange={(event) => props.onSlugChange(event.target.value)}
                maxLength={QUIZ_SLUG_MAX_LENGTH}
                disabled={isReadOnly || isSlugLocked}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={isSlugError ? true : undefined}
                aria-describedby={slugMessageId}
                className="min-w-0 flex-1 bg-transparent px-2 py-2 text-base outline-none disabled:cursor-not-allowed disabled:opacity-60 md:text-sm"
              />
              {isSlugLocked ? (
                <Lock className="mr-3 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
              ) : null}
            </div>
            {!isSlugLocked && !isReadOnly && !props.isSlugAuto ? (
              <Button type="button" variant="ghost" size="sm" className="cursor-pointer" onClick={props.onSlugReset}>
                Proposer depuis le titre
              </Button>
            ) : null}
          </div>
          <SlugMessage id={slugMessageId} check={slugCheck} isLocked={isSlugLocked} isAuto={props.isSlugAuto} />
        </div>
      </div>
    </Panel>
  );
}

function SlugMessage({
  id,
  check,
  isLocked,
  isAuto,
}: {
  id: string;
  check: SlugCheck;
  isLocked: boolean;
  isAuto: boolean;
}) {
  if (isLocked) {
    return (
      <p id={id} className="text-muted-foreground text-xs">
        Adresse figée depuis la première publication : la changer couperait les liens déjà partagés.
      </p>
    );
  }
  if (check.kind === "checking") {
    return (
      <p id={id} className="flex items-center gap-1.5 text-muted-foreground text-xs">
        <Spinner aria-hidden className="size-3" />
        Vérification de l'adresse…
      </p>
    );
  }
  if (check.kind === "available") {
    return (
      <p id={id} className="flex items-center gap-1.5 text-success text-xs">
        <Check className="size-3.5" strokeWidth={1.75} aria-hidden />
        Adresse disponible
      </p>
    );
  }
  if (check.kind === "taken" || check.kind === "invalid") {
    return (
      <p id={id} className="flex items-center gap-1.5 text-destructive text-xs">
        <CircleAlert className="size-3.5" strokeWidth={1.75} aria-hidden />
        {check.kind === "taken" ? "Cette adresse est déjà prise : choisissez-en une autre." : check.message}
      </p>
    );
  }
  if (check.kind === "error") {
    return (
      <p id={id} className="text-destructive text-xs">
        Impossible de vérifier l'adresse pour le moment.
      </p>
    );
  }
  return (
    <p id={id} className="text-muted-foreground text-xs">
      {isAuto ? "Proposée depuis le titre. " : ""}Minuscules, chiffres et tirets ; modifiable jusqu'à la première
      publication.
    </p>
  );
}
