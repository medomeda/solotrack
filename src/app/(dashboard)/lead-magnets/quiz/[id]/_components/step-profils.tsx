"use client";

import { useState } from "react";

import { Plus, Trash2, UsersRound } from "lucide-react";

import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { newProfile, profileAnswerCounts, removeProfile } from "@/lib/quiz-builder";
import type { PublishIssue } from "@/lib/quiz-engine";
import { QUIZ_MAX_PROFILES, type QuizContent, type QuizProfile } from "@/server/schemas/quiz-content";

import { focusIds, ICON_BUTTON_CLASS, plural } from "./builder-ui";
import { ProfilePotentialList } from "./profile-potential";
import { ScorePossible } from "./score-possible";
import { ScoringModePanel } from "./scoring-mode-panel";

type StepProfilsProps = {
  content: QuizContent;
  update: (change: (content: QuizContent) => QuizContent) => void;
  isReadOnly: boolean;
  issues: readonly PublishIssue[];
  onSelectProfile: (id: string | null) => void;
};

/** Étape 2 : les résultats possibles (nom, priorité), leur potentiel et la règle de départage. */
export function StepProfils({ content, update, isReadOnly, issues, onSelectProfile }: StepProfilsProps) {
  const [deleteId, setDeleteId] = useState<string | null>(null);
  const profiles = content.profiles;
  const isRanges = content.scoring.mode === "ranges";
  const canAdd = !isReadOnly && profiles.length < QUIZ_MAX_PROFILES;
  const counts = profileAnswerCounts(content);
  const namesMissing = new Set(
    issues.flatMap((issue) => (issue.code === "PROFILE_NAME_EMPTY" && issue.profileId ? [issue.profileId] : [])),
  );

  function addProfile() {
    const profile = newProfile(crypto.randomUUID());
    update((current) => ({ ...current, profiles: [...current.profiles, profile] }));
    onSelectProfile(profile.id);
    // Le champ du nom apparaît au rendu suivant : on y place le curseur
    requestAnimationFrame(() => document.getElementById(focusIds.profileName(profile.id))?.focus());
  }

  function patch(profileId: string, change: Partial<QuizProfile>) {
    update((current) => ({
      ...current,
      profiles: current.profiles.map((profile) => (profile.id === profileId ? { ...profile, ...change } : profile)),
    }));
  }

  function confirmDelete() {
    if (!deleteId) return;
    update((current) => removeProfile(current, deleteId));
    onSelectProfile(null);
    setDeleteId(null);
  }

  const deleting = profiles.find((profile) => profile.id === deleteId) ?? null;
  const deletingCount = deleting ? (counts.get(deleting.id) ?? 0) : 0;
  let deletionImpact = "Sa page de résultat sera retirée.";
  if (isRanges) deletionImpact = "Sa plage de score et sa page de résultat seront retirées.";
  else if (deletingCount > 0) {
    deletionImpact = `Les points qu'il reçoit de ${plural(deletingCount, "réponse")} seront retirés, ainsi que sa page de résultat.`;
  }

  const tieRule = (
    <Panel title="Comment le résultat est choisi" description="Les mêmes réponses donnent toujours le même profil">
      {isRanges ? (
        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-6">
          <li>Chaque réponse choisie ajoute ses points (0 à 10) au score global.</li>
          <li>Le profil dont la plage de score contient le total l'emporte.</li>
          <li>Si deux plages se chevauchent, la priorité la plus haute l'emporte.</li>
          <li>À priorité égale, le premier profil de la liste l'emporte.</li>
        </ol>
      ) : (
        <ol className="list-decimal space-y-1.5 pl-5 text-sm leading-6">
          <li>Chaque réponse choisie ajoute ses points aux profils concernés (0 à 10 points par profil).</li>
          <li>Le profil qui totalise le plus de points l'emporte.</li>
          <li>À égalité de points, la priorité la plus haute l'emporte.</li>
          <li>À priorité égale, le premier profil de la liste l'emporte.</li>
        </ol>
      )}
    </Panel>
  );

  if (profiles.length === 0) {
    return (
      <div className="space-y-10">
        <ScoringModePanel content={content} update={update} isReadOnly={isReadOnly} />
        <Panel title="Profils" description="Les résultats possibles du quiz, définis avant les questions">
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <UsersRound />
              </EmptyMedia>
              <EmptyTitle>Aucun profil pour le moment</EmptyTitle>
              <EmptyDescription>
                {isRanges
                  ? "Par exemple « Débutante » ou « Avancée » : chaque profil aura sa plage de score à l'étape Résultats."
                  : "Par exemple « Bâtisseuse » ou « Visionnaire » : chaque réponse donnera ensuite des points à un ou plusieurs profils."}
              </EmptyDescription>
            </EmptyHeader>
            {canAdd ? (
              <EmptyContent>
                <Button
                  id={focusIds.addProfile}
                  type="button"
                  className="h-11 cursor-pointer sm:h-8"
                  onClick={addProfile}
                >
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

  return (
    <div className="space-y-10">
      <ScoringModePanel content={content} update={update} isReadOnly={isReadOnly} />

      <Panel
        title="Profils"
        description={`${plural(profiles.length, "profil")} sur ${QUIZ_MAX_PROFILES} au plus. L'ordre de la liste sert au départage en dernier recours.`}
      >
        <div className="space-y-3">
          <div
            aria-hidden
            className="hidden grid-cols-[1.5rem_minmax(0,1fr)_7rem_2rem] gap-3 px-1 text-muted-foreground text-xs sm:grid"
          >
            <span />
            <span>Nom du profil</span>
            <span>Priorité (0 à 100)</span>
            <span />
          </div>
          <ol aria-label="Profils du quiz" className="divide-y border-y">
            {profiles.map((profile, position) => {
              const nameId = focusIds.profileName(profile.id);
              const isNameMissing = namesMissing.has(profile.id);
              return (
                <li
                  key={profile.id}
                  className="grid grid-cols-[1.5rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-2 py-3 sm:grid-cols-[1.5rem_minmax(0,1fr)_7rem_2rem]"
                >
                  <span className="text-muted-foreground text-sm tabular-nums">{position + 1}</span>
                  <div className="min-w-0">
                    <Input
                      id={nameId}
                      aria-label={`Nom du profil ${position + 1}`}
                      value={profile.name}
                      onChange={(event) => patch(profile.id, { name: event.target.value })}
                      maxLength={60}
                      disabled={isReadOnly}
                      placeholder="Ex. Bâtisseuse"
                      autoComplete="off"
                      aria-invalid={isNameMissing ? true : undefined}
                      aria-describedby={isNameMissing ? `${nameId}-error` : undefined}
                      className="h-11 sm:h-8 md:text-sm"
                    />
                    {isNameMissing ? (
                      <p id={`${nameId}-error`} className="mt-1 text-destructive text-xs">
                        Donnez un nom à ce profil.
                      </p>
                    ) : null}
                  </div>
                  <Input
                    type="number"
                    inputMode="numeric"
                    min={0}
                    max={100}
                    step={1}
                    aria-label={`Priorité du profil ${position + 1}`}
                    value={profile.priority}
                    onChange={(event) => {
                      const value = Number.parseInt(event.target.value, 10);
                      patch(profile.id, {
                        priority: Number.isNaN(value) ? 0 : Math.min(Math.max(value, 0), 100),
                      });
                    }}
                    disabled={isReadOnly}
                    className="col-start-2 h-11 w-28 tabular-nums sm:col-start-auto sm:h-8 sm:w-full md:text-sm"
                  />
                  {!isReadOnly ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      className={`${ICON_BUTTON_CLASS} col-start-3 row-start-1 text-muted-foreground hover:text-destructive sm:col-start-auto sm:row-start-auto`}
                      aria-label={`Supprimer le profil ${profile.name.trim() || position + 1}`}
                      onClick={() => setDeleteId(profile.id)}
                    >
                      <Trash2 />
                    </Button>
                  ) : (
                    <span />
                  )}
                </li>
              );
            })}
          </ol>
          {canAdd ? (
            <Button
              id={focusIds.addProfile}
              type="button"
              variant="ghost"
              size="sm"
              className="h-11 cursor-pointer sm:h-7"
              onClick={addProfile}
            >
              <Plus />
              Ajouter un profil
            </Button>
          ) : null}
          <p className="text-muted-foreground text-xs">
            {isRanges
              ? "Priorité : si deux plages de score se chevauchent, la plus haute l'emporte. Les points se donnent à l'étape Questions, les plages et la page de résultat à l'étape Résultats."
              : "Priorité : en cas d'égalité de points, la plus haute l'emporte. Les points se donnent à l'étape Questions, la page de résultat se rédige à l'étape Résultats."}
          </p>
        </div>
      </Panel>

      {isRanges ? (
        <Panel title="Score possible" description="L'étendue du score total, selon les points donnés aux réponses">
          <ScorePossible content={content} />
        </Panel>
      ) : (
        <Panel
          title="Potentiel des profils"
          description="Le maximum de points que chaque profil peut atteindre, pour juger l'équilibre du quiz"
        >
          <ProfilePotentialList content={content} />
        </Panel>
      )}

      {tieRule}

      <DeleteConfirmationDialog
        open={deleteId !== null}
        onOpenChange={(open) => (open ? undefined : setDeleteId(null))}
        title={deleting?.name.trim() ? `Supprimer le profil « ${deleting.name.trim()} » ?` : "Supprimer ce profil ?"}
        description={`${deletionImpact} La version déjà publiée n'est pas modifiée tant que vous ne republiez pas.`}
        confirmLabel="Supprimer le profil"
        onConfirm={confirmDelete}
      />
    </div>
  );
}
