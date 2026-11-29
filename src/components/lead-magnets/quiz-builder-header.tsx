import type { ReactNode } from "react";

import Link from "next/link";

import { ArrowLeft } from "lucide-react";

import { type BuilderStepItem, BuilderStepNav, BuilderTrailingLink } from "@/components/builder/builder-step-nav";
import { QuizStatusBadge, UnpublishedChangesBadge } from "@/components/lead-magnets/quiz-status-badge";
import type { QuizDisplayStatus } from "@/server/services/quizzes";

/**
 * En-tête commun du constructeur et des statistiques d'un quiz : retour à la liste, type, titre, statut,
 * étapes (boutons dans le constructeur, liens depuis les statistiques) et lien Statistiques.
 */
export function QuizBuilderHeader({
  quizId,
  title,
  displayStatus,
  hasUnpublishedChanges,
  steps,
  isStatsActive,
  aside,
  actions,
}: {
  quizId: string;
  title: string;
  displayStatus: QuizDisplayStatus;
  hasUnpublishedChanges: boolean;
  steps: readonly BuilderStepItem[];
  isStatsActive: boolean;
  /** Sous le titre : indicateur d'enregistrement. */
  aside?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Link
          href="/lead-magnets"
          className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
          Lead magnets
        </Link>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <p className="text-muted-foreground text-xs">Quiz</p>
            <h1 className="break-words font-semibold text-3xl leading-9">{title.trim() || "Quiz sans titre"}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <QuizStatusBadge status={displayStatus} />
              {hasUnpublishedChanges && displayStatus !== "archived" ? <UnpublishedChangesBadge /> : null}
              {aside}
            </div>
          </div>
          {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
        </header>
      </div>
      <BuilderStepNav
        label="Constructeur du quiz"
        steps={steps}
        trailing={
          <BuilderTrailingLink href={`/lead-magnets/quiz/${quizId}/statistiques`} isActive={isStatsActive}>
            Statistiques
          </BuilderTrailingLink>
        }
      />
    </div>
  );
}
