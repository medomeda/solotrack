"use client";

import { CircleAlert, CircleCheck, TriangleAlert, Wand2 } from "lucide-react";

import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { distributeProfileRanges, setProfileRange, setShowScore } from "@/lib/quiz-builder";
import { type PublishIssue, quizScoreWarnings } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";
import type { QuizContent, QuizProfile } from "@/server/schemas/quiz-content";

import { focusIds } from "./builder-ui";
import { formatScoreSpan, profileLabel, rangeBar, rangeBarLabel, rangeTone } from "./score-ranges";

type ScoreRangesEditorProps = {
  content: QuizContent;
  update: (change: (content: QuizContent) => QuizContent) => void;
  isReadOnly: boolean;
  issues: readonly PublishIssue[];
  onGoToQuestions: () => void;
};

/**
 * Étape Résultats, mode « par plage de score » : barre des scores possibles (un segment par profil), champs de / à par
 * profil, « Répartir automatiquement », trous (bloquants) et chevauchements (avertissements) signalés, et choix
 * d'afficher le score à la répondante. Les trous et plages invalides viennent des contrôles de publication, les
 * chevauchements de `quizScoreWarnings` : une seule source de vérité avec l'étape Publication.
 */
export function ScoreRangesEditor({ content, update, isReadOnly, issues, onGoToQuestions }: ScoreRangesEditorProps) {
  const bar = rangeBar(content);
  const warnings = quizScoreWarnings(content);
  const gapIssues = issues.filter((issue) => issue.code === "RANGE_GAP");
  const profileIssues = (profileId: string) =>
    issues.filter(
      (issue) => issue.profileId === profileId && (issue.code === "RANGE_MISSING" || issue.code === "RANGE_INVALID"),
    );
  const hasNoPoints = bar.max === 0;
  const isComplete =
    content.profiles.length > 0 &&
    bar.coverage.missing.length === 0 &&
    bar.coverage.invalid.length === 0 &&
    bar.coverage.gaps.length === 0 &&
    !hasNoPoints;

  function changeBound(profile: QuizProfile, bound: "min" | "max", raw: string) {
    const parsed = Number.parseInt(raw, 10);
    if (raw.trim() === "" && !profile.scoreRange) return;
    const value = Number.isNaN(parsed) ? 0 : parsed;
    // Première saisie sur un profil sans plage : l'autre borne prend la même valeur (un score unique), à ajuster
    const current = profile.scoreRange ?? { min: value, max: value };
    update((state) => setProfileRange(state, profile.id, { ...current, [bound]: value }));
  }

  return (
    <Panel
      title="Plages de score"
      description="Le profil de la répondante est celui dont la plage contient son score total"
    >
      <div
        id={focusIds.scoreRanges}
        tabIndex={-1}
        className="scroll-mt-24 space-y-6 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        {isReadOnly ? null : (
          <Button
            type="button"
            variant="outline"
            className="h-11 cursor-pointer sm:h-8"
            disabled={content.profiles.length === 0 || hasNoPoints}
            onClick={() => update(distributeProfileRanges)}
          >
            <Wand2 />
            Répartir automatiquement
          </Button>
        )}

        {hasNoPoints ? (
          <p className="flex flex-wrap items-start gap-x-1.5 rounded-md bg-warning-subtle px-3 py-2 text-sm text-warning">
            <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            <span>
              Aucune réponse ne rapporte de point : il n'y a pas encore de score à découper.{" "}
              <button type="button" className="cursor-pointer underline underline-offset-4" onClick={onGoToQuestions}>
                Donner des points à l'étape Questions
              </button>
            </span>
          </p>
        ) : null}

        <div className="space-y-1.5">
          <div
            role="img"
            aria-label={rangeBarLabel(bar)}
            className="relative h-10 overflow-hidden rounded-md border bg-muted"
          >
            {bar.segments.map((segment) => (
              <span
                key={segment.profileId}
                className={cn(
                  "absolute inset-y-0 flex items-center justify-center overflow-hidden px-1 font-medium text-xs tabular-nums ring-1 ring-inset",
                  rangeTone(segment.toneIndex).segment,
                )}
                style={{ left: `${segment.left}%`, width: `${segment.width}%` }}
              >
                {segment.width >= 9 ? formatScoreSpan(segment.from, segment.to).replace(" à ", "–") : null}
              </span>
            ))}
            {bar.gaps.map((gap) => (
              <span
                key={`gap-${gap.from}`}
                className="absolute inset-y-0 border border-destructive border-dashed bg-destructive/10"
                style={{ left: `${gap.left}%`, width: `${gap.width}%` }}
              />
            ))}
            {bar.overlaps.map((overlap) => (
              <span
                key={`overlap-${overlap.from}`}
                className="absolute inset-y-0 border-2 border-warning bg-warning/25"
                style={{ left: `${overlap.left}%`, width: `${overlap.width}%` }}
              />
            ))}
          </div>
          <div aria-hidden className="flex justify-between text-muted-foreground text-xs tabular-nums">
            <span>{bar.min}</span>
            <span>{bar.max}</span>
          </div>
          <p className="text-muted-foreground text-xs">
            <span className="mr-3 inline-flex items-center gap-1.5">
              <span
                aria-hidden
                className="inline-block h-3 w-4 border border-destructive border-dashed bg-destructive/10"
              />
              Trou : aucun profil
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span aria-hidden className="inline-block h-3 w-4 border-2 border-warning bg-warning/25" />
              Chevauchement
            </span>
          </p>
        </div>

        <ul aria-label="Plage de chaque profil" className="divide-y border-y">
          {content.profiles.map((profile, index) => {
            const name = profileLabel(profile, index);
            const rowIssues = profileIssues(profile.id);
            const errorId = `score-range-error-${profile.id}`;
            const range = profile.scoreRange;
            return (
              <li key={profile.id} className="space-y-1 py-3">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                  <span className="flex min-w-0 flex-1 basis-40 items-center gap-2 text-sm">
                    <span aria-hidden className={cn("size-3 shrink-0 rounded-full", rangeTone(index).dot)} />
                    <span className="min-w-0 truncate font-medium">{name}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Label htmlFor={focusIds.scoreRangeMin(profile.id)} className="font-normal text-muted-foreground">
                      De
                    </Label>
                    <Input
                      id={focusIds.scoreRangeMin(profile.id)}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      aria-label={`Score minimum du profil ${name}`}
                      aria-invalid={rowIssues.length > 0 ? true : undefined}
                      aria-describedby={rowIssues.length > 0 ? errorId : undefined}
                      value={range ? range.min : ""}
                      disabled={isReadOnly}
                      onFocus={(event) => event.target.select()}
                      onChange={(event) => changeBound(profile, "min", event.target.value)}
                      className="h-11 w-20 tabular-nums sm:h-8 md:text-sm"
                    />
                    <Label htmlFor={`score-range-max-${profile.id}`} className="font-normal text-muted-foreground">
                      à
                    </Label>
                    <Input
                      id={`score-range-max-${profile.id}`}
                      type="number"
                      inputMode="numeric"
                      min={0}
                      step={1}
                      aria-label={`Score maximum du profil ${name}`}
                      aria-invalid={rowIssues.length > 0 ? true : undefined}
                      aria-describedby={rowIssues.length > 0 ? errorId : undefined}
                      value={range ? range.max : ""}
                      disabled={isReadOnly}
                      onFocus={(event) => event.target.select()}
                      onChange={(event) => changeBound(profile, "max", event.target.value)}
                      className="h-11 w-20 tabular-nums sm:h-8 md:text-sm"
                    />
                  </span>
                </div>
                {rowIssues.length > 0 ? (
                  <p id={errorId} className="text-destructive text-xs">
                    {rowIssues[0]?.message}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>

        <div aria-live="polite" className="space-y-2 text-sm">
          {isComplete ? (
            <p className="flex items-start gap-2">
              <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" strokeWidth={1.75} aria-hidden />
              Tous les scores de {bar.min} à {bar.max} mènent à un profil.
            </p>
          ) : null}
          {gapIssues.map((issue) => (
            <p
              key={`${issue.scoreFrom}-${issue.scoreTo}`}
              id={issue.scoreFrom === undefined ? undefined : focusIds.scoreGap(issue.scoreFrom)}
              tabIndex={-1}
              className="flex scroll-mt-24 items-start gap-2 rounded-sm text-destructive outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
              {issue.message}
            </p>
          ))}
          {warnings.map((warning) => (
            <p
              key={warning.code === "RANGE_OVERLAP" ? `overlap-${warning.from}` : `unreachable-${warning.profileId}`}
              id={warning.code === "RANGE_OVERLAP" ? focusIds.scoreOverlap(warning.from) : undefined}
              tabIndex={warning.code === "RANGE_OVERLAP" ? -1 : undefined}
              className="flex scroll-mt-24 items-start gap-2 rounded-sm text-warning outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <TriangleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
              <span>
                {warning.message}
                <span className="block text-muted-foreground text-xs">
                  Avertissement : n'empêche pas la publication.
                </span>
              </span>
            </p>
          ))}
        </div>

        <div className="flex items-start gap-3 border-t pt-4">
          <Checkbox
            id={focusIds.showScore}
            checked={content.scoring.showScore}
            disabled={isReadOnly}
            onCheckedChange={(checked) => update((current) => setShowScore(current, checked === true))}
            className="mt-0.5 cursor-pointer"
          />
          <div className="space-y-1">
            <Label htmlFor={focusIds.showScore} className="cursor-pointer font-medium">
              Afficher le score à la répondante
            </Label>
            <p className="text-muted-foreground text-xs leading-5">
              Elle voit « Votre score : 24 / 40 » avec le titre et le texte de son résultat, même si la capture est
              obligatoire après le résultat.
            </p>
          </div>
        </div>
      </div>
    </Panel>
  );
}
