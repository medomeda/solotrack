"use client";

import { useState } from "react";

import { CircleAlert, Plus, Trash2, UserRoundPlus } from "lucide-react";

import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { newProfile, profileAnswerCounts, removeProfile } from "@/lib/quiz-builder";
import { isHttpUrl, type PublishIssue } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";
import { QUIZ_MAX_PROFILES, type QuizContent, type QuizProfile } from "@/server/schemas/quiz-content";
import type { TagOption } from "@/server/services/contact-types";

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
};

/** Étape 3 : profils (nom, priorité, résultat, Étiquette, appel à l'action) et règle d'égalité. */
export function StepResultats({
  content,
  update,
  isReadOnly,
  issues,
  tags,
  onTagCreated,
  selectedProfileId,
  onSelectProfile,
}: StepResultatsProps) {
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const profiles = content.profiles;
  const selected = profiles.find((profile) => profile.id === selectedProfileId) ?? profiles[0] ?? null;
  const counts = profileAnswerCounts(content);
  const canAdd = !isReadOnly && profiles.length < QUIZ_MAX_PROFILES;

  function addProfile() {
    const profile = newProfile(crypto.randomUUID());
    update((current) => ({ ...current, profiles: [...current.profiles, profile] }));
    onSelectProfile(profile.id);
  }

  function patch(profileId: string, change: Partial<QuizProfile>) {
    update((current) => ({
      ...current,
      profiles: current.profiles.map((profile) => (profile.id === profileId ? { ...profile, ...change } : profile)),
    }));
  }

  function confirmDelete() {
    if (!deleteId) return;
    const position = profiles.findIndex((profile) => profile.id === deleteId);
    const neighbour = profiles[position + 1] ?? profiles[position - 1] ?? null;
    update((current) => removeProfile(current, deleteId));
    onSelectProfile(neighbour?.id ?? null);
    setDeleteId(null);
  }

  const tieRule = (
    <Panel title="En cas d'égalité" description="Le résultat est toujours le même pour les mêmes réponses">
      <ol className="list-decimal space-y-1.5 pl-5 text-sm">
        <li>Le profil qui totalise le plus de réponses l'emporte.</li>
        <li>À égalité, la priorité la plus haute l'emporte.</li>
        <li>À priorité égale, le premier profil défini (le plus haut dans la liste) l'emporte.</li>
      </ol>
    </Panel>
  );

  if (profiles.length === 0 || !selected) {
    return (
      <div className="space-y-10">
        <Panel
          title="Résultats"
          description="Un profil par résultat possible ; la répondante reçoit celui qui lui correspond"
        >
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <UserRoundPlus />
              </EmptyMedia>
              <EmptyTitle>Aucun profil pour le moment</EmptyTitle>
              <EmptyDescription>
                Par exemple « Bâtisseuse » : un nom, un résultat rédigé, une Étiquette.
              </EmptyDescription>
            </EmptyHeader>
            {canAdd ? (
              <EmptyContent>
                <Button type="button" className="cursor-pointer" onClick={addProfile}>
                  <Plus />
                  Ajouter un profil
                </Button>
              </EmptyContent>
            ) : null}
          </Empty>
        </Panel>
        {tieRule}
      </div>
    );
  }

  const selectedIndex = profiles.indexOf(selected);
  const selectedIssues = issues.filter((issue) => issue.profileId === selected.id);
  const profilesWithIssues = new Set(issues.flatMap((issue) => (issue.profileId ? [issue.profileId] : [])));
  const isCtaUrlInvalid = selected.ctaUrl.trim() !== "" && !isHttpUrl(selected.ctaUrl.trim());
  const fieldId = (name: string) => `profile-${name}`;

  return (
    <div className="space-y-10">
      <Panel
        title="Résultats"
        description="Un profil par résultat possible ; la répondante reçoit celui qui lui correspond"
      >
        <div className="grid gap-8 lg:grid-cols-[16rem_minmax(0,1fr)]">
          <nav aria-label="Profils du quiz" className="space-y-2">
            <ol className="divide-y border-y">
              {profiles.map((profile, position) => {
                const isSelected = profile.id === selected.id;
                const count = counts.get(profile.id) ?? 0;
                return (
                  <li key={profile.id}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => onSelectProfile(profile.id)}
                      className={cn(
                        "flex w-full cursor-pointer items-start gap-2 border-l-2 px-2 py-3 text-left text-sm outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring",
                        isSelected ? "border-l-primary bg-accent" : "border-l-transparent",
                      )}
                    >
                      <span className="min-w-0 flex-1">
                        <span className="block font-medium">{profile.name || `Profil ${position + 1}`}</span>
                        <span className="block text-muted-foreground text-xs">
                          {count === 0
                            ? "Aucune réponse n'y mène"
                            : `${count} réponse${count > 1 ? "s" : ""} y mène${count > 1 ? "nt" : ""}`}
                          {" · "}priorité {profile.priority}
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
            {canAdd ? (
              <Button type="button" variant="ghost" size="sm" className="cursor-pointer" onClick={addProfile}>
                <Plus />
                Ajouter un profil
              </Button>
            ) : null}
            <p className="text-muted-foreground text-xs">
              L'ordre de la liste est l'ordre de définition, utilisé en dernier recours en cas d'égalité.
            </p>
          </nav>

          <div className="min-w-0 space-y-5">
            <div className="flex items-center justify-between gap-2">
              <p className="font-medium text-sm">Profil {selectedIndex + 1}</p>
              {!isReadOnly ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="cursor-pointer text-destructive hover:text-destructive"
                  onClick={() => setDeleteId(selected.id)}
                >
                  <Trash2 />
                  Supprimer le profil
                </Button>
              ) : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_8rem]">
              <div className="grid gap-1.5">
                <Label htmlFor={fieldId("name")}>Nom du profil</Label>
                <Input
                  id={fieldId("name")}
                  value={selected.name}
                  onChange={(event) => patch(selected.id, { name: event.target.value })}
                  maxLength={60}
                  disabled={isReadOnly}
                  placeholder="Ex. Bâtisseuse"
                  autoComplete="off"
                  className="md:text-sm"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={fieldId("priority")}>Priorité</Label>
                <Input
                  id={fieldId("priority")}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100}
                  step={1}
                  value={selected.priority}
                  onChange={(event) => {
                    const value = Number.parseInt(event.target.value, 10);
                    patch(selected.id, { priority: Number.isNaN(value) ? 0 : Math.min(Math.max(value, 0), 100) });
                  }}
                  disabled={isReadOnly}
                  aria-describedby={fieldId("priority-hint")}
                  className="tabular-nums md:text-sm"
                />
              </div>
            </div>
            <p id={fieldId("priority-hint")} className="-mt-2 text-muted-foreground text-xs">
              Priorité de 0 à 100 : la plus haute l'emporte en cas d'égalité de réponses.
            </p>

            <div className="grid gap-1.5">
              <Label htmlFor={fieldId("result-title")}>Titre du résultat</Label>
              <Input
                id={fieldId("result-title")}
                value={selected.resultTitle}
                onChange={(event) => patch(selected.id, { resultTitle: event.target.value })}
                maxLength={160}
                disabled={isReadOnly}
                placeholder="Ex. Vous êtes une Bâtisseuse"
                autoComplete="off"
                className="md:text-sm"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor={fieldId("result-text")}>Texte du résultat</Label>
              <Textarea
                id={fieldId("result-text")}
                value={selected.resultText}
                onChange={(event) => patch(selected.id, { resultText: event.target.value })}
                maxLength={4000}
                rows={7}
                disabled={isReadOnly}
                placeholder="La valeur offerte : ce que ce profil révèle, ses forces, un premier conseil à appliquer seule."
                className="md:text-sm"
              />
              <p className="text-muted-foreground text-xs">
                Principe 70/30 : ce texte doit suffire seul ; l'appel à l'action propose la suite, l'accompagnement.
              </p>
            </div>

            <div className="grid gap-1.5">
              <Label htmlFor={fieldId("tag")}>Étiquette posée sur la répondante</Label>
              <TagPicker
                key={selected.id}
                id={fieldId("tag")}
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
                <Label htmlFor={fieldId("cta-label")} className="font-normal">
                  Texte du bouton
                </Label>
                <Input
                  id={fieldId("cta-label")}
                  value={selected.ctaLabel}
                  onChange={(event) => patch(selected.id, { ctaLabel: event.target.value })}
                  maxLength={60}
                  disabled={isReadOnly}
                  placeholder="Ex. Prendre rendez-vous"
                  autoComplete="off"
                  className="md:text-sm"
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={fieldId("cta-url")} className="font-normal">
                  Lien du bouton
                </Label>
                <Input
                  id={fieldId("cta-url")}
                  type="url"
                  inputMode="url"
                  value={selected.ctaUrl}
                  onChange={(event) => patch(selected.id, { ctaUrl: event.target.value })}
                  maxLength={500}
                  disabled={isReadOnly}
                  placeholder="https://"
                  autoComplete="off"
                  aria-invalid={isCtaUrlInvalid ? true : undefined}
                  aria-describedby={isCtaUrlInvalid ? fieldId("cta-url-error") : undefined}
                  className="md:text-sm"
                />
                {isCtaUrlInvalid ? (
                  <p id={fieldId("cta-url-error")} className="text-destructive text-xs">
                    Le lien doit commencer par http:// ou https://.
                  </p>
                ) : null}
              </div>
            </fieldset>

            {selectedIssues.length > 0 ? (
              <ul className="space-y-1 rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning">
                {selectedIssues.map((issue) => (
                  <li key={issue.code}>{issue.message}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
      </Panel>

      {tieRule}

      <DeleteConfirmationDialog
        open={deleteId !== null}
        onOpenChange={(open) => (open ? undefined : setDeleteId(null))}
        title="Supprimer ce profil ?"
        description="Les réponses rattachées à ce profil n'auront plus de profil : rattachez-les à un autre avant de publier. La version déjà publiée n'est pas modifiée tant que vous ne republiez pas."
        confirmLabel="Supprimer le profil"
        onConfirm={confirmDelete}
      />
    </div>
  );
}
