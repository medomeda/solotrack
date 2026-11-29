import { TriangleAlert } from "lucide-react";

import { profilePotential } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";
import type { QuizContent } from "@/server/schemas/quiz-content";

import { focusIds } from "./builder-ui";

/**
 * Potentiel de chaque profil (maximum de points atteignable, ADR 005 §2) : barre relative au plus haut potentiel,
 * signalement « peu probable » (moins de la moitié du plus haut) et « inatteignable » (aucun point). Information,
 * jamais bloquante en soi (l'inatteignable est un contrôle de publication, à l'étape Questions).
 */
export function ProfilePotentialList({ content, isCompact = false }: { content: QuizContent; isCompact?: boolean }) {
  const potentials = profilePotential(content);
  const hasPoints = potentials.some((entry) => entry.potential > 0);
  const names = new Map(
    content.profiles.map((profile, index) => [profile.id, profile.name.trim() || `Profil ${index + 1}`]),
  );

  return (
    <div className="space-y-3">
      <ul aria-label="Potentiel par profil" className={isCompact ? "space-y-2.5" : "space-y-3"}>
        {potentials.map((entry) => {
          const isUnreachable = hasPoints && entry.potential === 0;
          const isWarning = isUnreachable || entry.isUnlikely;
          const percent = Math.round(entry.share * 100);
          return (
            <li
              key={entry.profileId}
              id={focusIds.profilePotential(entry.profileId)}
              tabIndex={-1}
              className="grid scroll-mt-24 grid-cols-[minmax(0,8rem)_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 rounded-sm text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="truncate font-medium">{names.get(entry.profileId)}</span>
              <span aria-hidden className="h-2 overflow-hidden rounded-full bg-muted">
                <span
                  className={cn("block h-full rounded-full", isWarning ? "bg-warning" : "bg-primary")}
                  style={{ width: `${percent}%` }}
                />
              </span>
              <span className="text-right text-muted-foreground text-xs tabular-nums">
                {entry.potential} {entry.potential > 1 ? "points" : "point"} au plus
              </span>
              {isWarning ? (
                <span className="col-span-3 flex items-start gap-1.5 text-warning text-xs">
                  <TriangleAlert className="mt-px size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                  {isUnreachable
                    ? "Inatteignable : aucune réponse ne lui donne de point."
                    : `Peu probable : ${percent} % du potentiel le plus élevé. Donnez-lui des points sur d'autres réponses.`}
                </span>
              ) : null}
            </li>
          );
        })}
      </ul>
      {hasPoints ? null : (
        <p className="text-muted-foreground text-xs">
          Aucun point attribué pour l'instant : le potentiel apparaîtra dès que les réponses donneront des points (étape
          Questions).
        </p>
      )}
      {hasPoints && !isCompact ? (
        <p className="text-muted-foreground text-xs">
          Potentiel : total obtenu en choisissant, à chaque question, la réponse qui donne le plus de points au profil.
          Un profil sous la moitié du potentiel le plus élevé est signalé peu probable (information, non bloquante).
        </p>
      ) : null}
    </div>
  );
}
