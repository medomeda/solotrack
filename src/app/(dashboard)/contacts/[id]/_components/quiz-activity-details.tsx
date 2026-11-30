"use client";

import { type ReactNode, useState } from "react";

import { ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";

import type { QuizActivityDetails } from "./activity-helpers";

type QuizActivityDetailsPanelProps = { activityId: string; details: QuizActivityDetails };

/**
 * Détail dépliable d'un quiz complété : questions et réponses telles qu'affichées, points par profil, champs
 * complémentaires, moment de la capture, « connu par », UTM, référent. Chaque bloc n'apparaît que s'il a un contenu
 * (les Activités antérieures à la refonte du 2026-11-29 n'ont ni points, ni champs complémentaires, ni moment).
 */
export function QuizActivityDetailsPanel({ activityId, details }: QuizActivityDetailsPanelProps) {
  const [isExpanded, setIsExpanded] = useState(false);
  const panelId = `quiz-details-${activityId}`;
  const hasTraffic = details.utm.length > 0 || details.referrerHost !== null;
  const count = details.answers.length;
  const hasScores = details.profileScores.length > 0;
  const hasScore = details.score !== null;
  const hasExtras = details.extraFields.length > 0;
  const hasContext =
    details.heardFrom !== null || details.captureMoment !== null || hasTraffic || details.hasConsent !== null;

  return (
    <div className="mt-1.5">
      <button
        type="button"
        aria-expanded={isExpanded}
        aria-controls={panelId}
        className="inline-flex min-h-8 cursor-pointer items-center gap-1 rounded-sm font-medium text-primary text-xs underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
        onClick={() => setIsExpanded((current) => !current)}
      >
        <ChevronDown
          className={cn(
            "size-3.5 transition-transform duration-150 motion-reduce:transition-none",
            isExpanded && "rotate-180",
          )}
          strokeWidth={1.75}
          aria-hidden
        />
        {isExpanded ? "Masquer les réponses" : expandLabel(count)}
      </button>

      {isExpanded ? (
        <div id={panelId} className="mt-1.5 space-y-3 rounded-lg bg-muted/60 px-3 py-2.5 text-sm">
          {count > 0 ? (
            <ol className="space-y-2.5">
              {details.answers.map((entry, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: liste figée (instantané de la participation), deux questions peuvent avoir le même texte
                <li key={`${index}-${entry.question}`} className="space-y-0.5">
                  <p className="text-muted-foreground leading-5">
                    <span className="tabular-nums">{index + 1}.</span> {entry.question}
                  </p>
                  <p className="font-medium leading-5">{entry.answer}</p>
                </li>
              ))}
            </ol>
          ) : null}

          {details.score ? (
            <p className={cn("font-medium tabular-nums", count > 0 && "border-t pt-2.5")}>
              {`Score : ${details.score.total} / ${details.score.max}`}
            </p>
          ) : null}

          {hasScores ? (
            <DetailGroup title="Points par profil" hasDivider={count > 0}>
              {details.profileScores.map((entry, index) => (
                <DetailRow
                  // biome-ignore lint/suspicious/noArrayIndexKey: instantané figé, deux profils peuvent porter le même nom
                  key={`${index}-${entry.profileName}`}
                  term={entry.profileName}
                  value={`${entry.points} point${Math.abs(entry.points) > 1 ? "s" : ""}`}
                  isNumeric
                />
              ))}
            </DetailGroup>
          ) : null}

          {hasExtras ? (
            <DetailGroup title="Champs complémentaires" hasDivider={count > 0 || hasScores || hasScore}>
              {details.extraFields.map((entry, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: instantané figé, deux champs peuvent porter le même libellé
                <DetailRow key={`${index}-${entry.label}`} term={entry.label} value={entry.value} />
              ))}
            </DetailGroup>
          ) : null}

          {hasContext ? (
            <dl
              className={cn(
                "grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1",
                (count > 0 || hasScores || hasScore || hasExtras) && "border-t pt-2.5",
              )}
            >
              {details.captureMoment ? <DetailRow term="Coordonnées laissées" value={details.captureMoment} /> : null}
              {details.heardFrom ? <DetailRow term="Connu par" value={details.heardFrom} /> : null}
              {details.utm.map((entry) => (
                <DetailRow key={entry.label} term={`UTM ${entry.label.toLowerCase()}`} value={entry.value} />
              ))}
              {details.referrerHost ? <DetailRow term="Site référent" value={details.referrerHost} /> : null}
              {details.hasConsent !== null ? (
                <DetailRow term="Consentement marketing" value={details.hasConsent ? "Donné" : "Non donné"} />
              ) : null}
            </dl>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function expandLabel(count: number): string {
  if (count > 1) return `Voir les ${count} réponses`;
  if (count === 1) return "Voir la réponse";
  return "Voir le détail";
}

function DetailGroup({ title, hasDivider, children }: { title: string; hasDivider: boolean; children: ReactNode }) {
  return (
    <div className={cn("space-y-1.5", hasDivider && "border-t pt-2.5")}>
      <p className="font-medium text-muted-foreground text-xs">{title}</p>
      <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1">{children}</dl>
    </div>
  );
}

function DetailRow({ term, value, isNumeric = false }: { term: string; value: string; isNumeric?: boolean }) {
  return (
    <>
      <dt className="text-muted-foreground">{term}</dt>
      <dd className={cn("break-words", isNumeric && "tabular-nums")}>{value}</dd>
    </>
  );
}
