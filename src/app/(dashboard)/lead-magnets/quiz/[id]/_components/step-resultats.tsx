"use client";

import { CircleAlert, Lock, UsersRound } from "lucide-react";

import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { isHttpUrl, isResultLocked, type PublishIssue } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";
import type { QuizContent, QuizProfile } from "@/server/schemas/quiz-content";
import type { TagOption } from "@/server/services/contact-types";

import { focusIds } from "./builder-ui";
import { ResultListEditor } from "./result-list-editor";
import { ScoreRangesEditor } from "./score-ranges-editor";
import { TagPicker } from "./tag-picker";

type StepResultatsProps = {
  content: QuizContent;
  update: (change: (content: QuizContent) => QuizContent) => void;
  isReadOnly: boolean;
  issues: readonly PublishIssue[];
  tags: readonly TagOption[];
  onTagCreated: (tag: TagOption) => void;
  selectedProfileId: string | null;
  onSelectProfile: (id: string | null) => void;
  onGoToProfiles: () => void;
  onGoToCapture: () => void;
  onGoToQuestions: () => void;
};

const RESULT_LISTS = [
  {
    key: "strengths",
    label: "Forces",
    itemLabel: "une force",
    placeholder: "Ex. Vous tenez vos engagements dans la durée",
  },
  {
    key: "improvements",
    label: "Axes de progrès",
    itemLabel: "un axe de progrès",
    placeholder: "Ex. Déléguer plus tôt",
  },
  {
    key: "recommendations",
    label: "Recommandations",
    itemLabel: "une recommandation",
    placeholder: "Ex. Bloquez une heure par semaine pour votre stratégie",
  },
] as const;

/** Étape 4 : la page de résultat de chaque profil (titre, texte, listes, Étiquette, appel à l'action). */
export function StepResultats({
  content,
  update,
  isReadOnly,
  issues,
  tags,
  onTagCreated,
  selectedProfileId,
  onSelectProfile,
  onGoToProfiles,
  onGoToCapture,
  onGoToQuestions,
}: StepResultatsProps) {
  const profiles = content.profiles;
  const selected = profiles.find((profile) => profile.id === selectedProfileId) ?? profiles[0] ?? null;
  const isLocked = isResultLocked(content.capture.mode);

  function patch(profileId: string, change: Partial<QuizProfile>) {
    update((current) => ({
      ...current,
      profiles: current.profiles.map((profile) => (profile.id === profileId ? { ...profile, ...change } : profile)),
    }));
  }

  if (profiles.length === 0 || !selected) {
    return (
      <Panel title="Résultats" description="La page que la répondante découvre pour son profil">
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <UsersRound />
            </EmptyMedia>
            <EmptyTitle>Aucun profil pour le moment</EmptyTitle>
            <EmptyDescription>Chaque profil a sa page de résultat. Commencez par définir les profils.</EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button type="button" variant="outline" className="h-11 cursor-pointer sm:h-8" onClick={onGoToProfiles}>
              Aller à l'étape Profils
            </Button>
          </EmptyContent>
        </Empty>
      </Panel>
    );
  }

  const selectedIndex = profiles.indexOf(selected);
  const selectedIssues = issues.filter((issue) => issue.step === "resultats" && issue.profileId === selected.id);
  const profilesWithIssues = new Set(
    issues.flatMap((issue) => (issue.step === "resultats" && issue.profileId ? [issue.profileId] : [])),
  );
  const isCtaUrlInvalid = selected.ctaUrl.trim() !== "" && !isHttpUrl(selected.ctaUrl.trim());
  const isCtaLabelMissing = selected.ctaUrl.trim() !== "" && selected.ctaLabel.trim() === "";
  const isTextMissing = selectedIssues.some((issue) => issue.code === "PROFILE_RESULT_EMPTY");
  const profileName = selected.name.trim() || `Profil ${selectedIndex + 1}`;

  return (
    <div className="space-y-10">
      {content.scoring.mode === "ranges" ? (
        <ScoreRangesEditor
          content={content}
          update={update}
          isReadOnly={isReadOnly}
          issues={issues}
          onGoToQuestions={onGoToQuestions}
        />
      ) : null}
      <Panel title="Résultats" description="La page que la répondante découvre pour son profil">
        <div className="grid gap-8 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <nav aria-label="Profils du quiz" className="space-y-2">
            <ol className="divide-y border-y">
              {profiles.map((profile, position) => {
                const isSelected = profile.id === selected.id;
                return (
                  <li key={profile.id}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => onSelectProfile(profile.id)}
                      className={cn(
                        "flex min-h-11 w-full cursor-pointer items-start gap-2 border-l-2 px-2 py-3 text-left text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                        isSelected ? "border-l-primary bg-accent" : "border-l-transparent",
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{profile.name || `Profil ${position + 1}`}</span>
                        <span className="block text-muted-foreground text-xs">
                          {profile.resultText.trim() === "" ? "Résultat à rédiger" : "Résultat rédigé"}
                        </span>
                      </span>
                      {profilesWithIssues.has(profile.id) ? (
                        <CircleAlert
                          className="mt-0.5 size-4 shrink-0 text-warning"
                          strokeWidth={1.75}
                          aria-label="À compléter"
                        />
                      ) : null}
                    </button>
                  </li>
                );
              })}
            </ol>
            <p className="text-muted-foreground text-xs">
              Nom, priorité, ajout et suppression des profils :{" "}
              <button
                type="button"
                className="cursor-pointer text-primary underline-offset-4 hover:underline"
                onClick={onGoToProfiles}
              >
                étape Profils
              </button>
              .
            </p>
          </nav>

          <div className="min-w-0 space-y-6">
            <p className="font-medium text-sm">Résultat du profil « {profileName} »</p>

            <div className="grid gap-1.5">
              <Label htmlFor="profile-result-title">Titre du résultat</Label>
              <Input
                id="profile-result-title"
                value={selected.resultTitle}
                onChange={(event) => patch(selected.id, { resultTitle: event.target.value })}
                maxLength={160}
                disabled={isReadOnly}
                placeholder={`Ex. Vous êtes une ${selected.name.trim() || "Bâtisseuse"}`}
                autoComplete="off"
                className="h-11 sm:h-8 md:text-sm"
              />
              <p className="text-muted-foreground text-xs">Vide : le nom du profil sert de titre.</p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={focusIds.resultText}>Texte du résultat</Label>
              <Textarea
                id={focusIds.resultText}
                value={selected.resultText}
                onChange={(event) => patch(selected.id, { resultText: event.target.value })}
                maxLength={4000}
                rows={6}
                disabled={isReadOnly}
                aria-invalid={isTextMissing ? true : undefined}
                placeholder="La valeur offerte : ce que ce profil révèle, un premier conseil à appliquer seule."
                className="md:text-sm"
              />
              <p className="text-muted-foreground text-xs">
                Principe 70/30 : ce texte doit suffire seul ; l'appel à l'action propose la suite, l'accompagnement.
              </p>
            </div>

            <section
              id={focusIds.resultLists}
              tabIndex={-1}
              aria-labelledby="result-lists-heading"
              className="scroll-mt-24 space-y-4 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <div className="space-y-1">
                <h4 id="result-lists-heading" className="font-medium text-sm">
                  Forces, axes de progrès, recommandations
                </h4>
                <p className="text-muted-foreground text-xs">
                  Facultatives, 5 éléments au plus chacune ; affichées sous le texte du résultat si elles sont remplies.
                </p>
              </div>
              {isLocked ? (
                <p className="flex items-start gap-2 rounded-md bg-muted px-3 py-2 text-sm">
                  <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                  <span>
                    Capture obligatoire après le résultat : ces listes et l'appel à l'action ne s'affichent qu'après
                    l'envoi du formulaire. Prévoyez au moins un élément à débloquer.{" "}
                    <button
                      type="button"
                      className="cursor-pointer text-primary underline-offset-4 hover:underline"
                      onClick={onGoToCapture}
                    >
                      Régler la capture
                    </button>
                  </span>
                </p>
              ) : null}
              <div className="grid gap-6">
                {RESULT_LISTS.map((list) => (
                  <ResultListEditor
                    key={`${selected.id}-${list.key}`}
                    id={`profile-${list.key}`}
                    label={list.label}
                    itemLabel={list.itemLabel}
                    placeholder={list.placeholder}
                    items={selected[list.key]}
                    isReadOnly={isReadOnly}
                    onChange={(items) => patch(selected.id, { [list.key]: items })}
                  />
                ))}
              </div>
            </section>

            <div className="grid gap-1.5">
              <Label htmlFor={focusIds.resultTag}>Étiquette posée sur la répondante</Label>
              <TagPicker
                key={selected.id}
                id={focusIds.resultTag}
                value={selected.tagId}
                tags={tags}
                suggestedName={selected.name}
                isReadOnly={isReadOnly}
                onChange={(tagId) => patch(selected.id, { tagId })}
                onTagCreated={onTagCreated}
              />
            </div>

            <fieldset className="grid gap-4 sm:grid-cols-2">
              <legend className="mb-2 font-medium text-sm">Appel à l'action (facultatif)</legend>
              <div className="grid gap-1.5">
                <Label htmlFor={focusIds.resultCtaLabel} className="font-normal">
                  Texte du bouton
                </Label>
                <Input
                  id={focusIds.resultCtaLabel}
                  value={selected.ctaLabel}
                  onChange={(event) => patch(selected.id, { ctaLabel: event.target.value })}
                  maxLength={60}
                  disabled={isReadOnly}
                  placeholder="Ex. Prendre rendez-vous"
                  autoComplete="off"
                  aria-invalid={isCtaLabelMissing ? true : undefined}
                  className="h-11 sm:h-8 md:text-sm"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={focusIds.resultCtaUrl} className="font-normal">
                  Lien du bouton
                </Label>
                <Input
                  id={focusIds.resultCtaUrl}
                  type="url"
                  inputMode="url"
                  value={selected.ctaUrl}
                  onChange={(event) => patch(selected.id, { ctaUrl: event.target.value })}
                  maxLength={500}
                  disabled={isReadOnly}
                  placeholder="https://"
                  autoComplete="off"
                  aria-invalid={isCtaUrlInvalid ? true : undefined}
                  aria-describedby={isCtaUrlInvalid ? "profile-cta-url-error" : undefined}
                  className="h-11 sm:h-8 md:text-sm"
                />
                {isCtaUrlInvalid ? (
                  <p id="profile-cta-url-error" className="text-destructive text-xs">
                    Le lien doit commencer par http:// ou https://.
                  </p>
                ) : null}
              </div>
            </fieldset>

            {selectedIssues.length > 0 ? (
              <ul className="space-y-1 rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning">
                {selectedIssues.map((issue, position) => (
                  // Plusieurs RESULT_ITEM_EMPTY possibles pour un même profil (une par liste)
                  // biome-ignore lint/suspicious/noArrayIndexKey: messages sans identifiant propre
                  <li key={`${issue.code}-${position}`}>{issue.message}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      </Panel>
    </div>
  );
}
