import { TriangleAlert } from "lucide-react";

import type { PublishIssue } from "@/lib/quiz-engine";
import { quizScoreBounds } from "@/lib/quiz-engine";
import type { QuizContent } from "@/server/schemas/quiz-content";

import { focusIds } from "./builder-ui";
import { scorePossibleLabel } from "./score-ranges";

/**
 * « Score possible : de X à Y points » (mode « par plage de score ») : somme, par question, du plus petit et du plus
 * grand nombre de points parmi ses réponses. Remplace le potentiel des profils, qui n'existe qu'en mode « points par
 * profil ». Rappelle le contrôle bloquant « aucun point » (`SCORE_ALL_ZERO`).
 */
export function ScorePossible({ content, issues = [] }: { content: QuizContent; issues?: readonly PublishIssue[] }) {
  const bounds = quizScoreBounds(content);
  const allZero = issues.find((issue) => issue.code === "SCORE_ALL_ZERO");
  return (
    <div
      id={focusIds.scoreSummary}
      tabIndex={-1}
      className="scroll-mt-24 space-y-2 rounded-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <p className="font-medium text-sm tabular-nums" aria-live="polite">
        {scorePossibleLabel(bounds)}
      </p>
      {allZero ? (
        <p className="flex items-start gap-1.5 text-warning text-xs">
          <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
          {allZero.message}
        </p>
      ) : null}
      <p className="text-muted-foreground text-xs leading-5">
        Total obtenu en choisissant, à chaque question, la réponse qui rapporte le moins (minimum) ou le plus (maximum)
        de points. Les plages de score de chaque profil se règlent à l'étape Résultats.
      </p>
    </div>
  );
}
