"use client";

import Link from "next/link";

import { CircleAlert, TriangleAlert } from "lucide-react";

import type { SequenceIssue } from "@/lib/email-sequence-rules";

import { focusAnchor, issueTarget } from "./issue-target";

const LINK_CLASS =
  "inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-sm text-primary text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0";

/**
 * Liste des problèmes (bloquants ou avertissements) avec un lien « Corriger » vers le champ concerné. Partagée par le
 * dialogue d'activation et le panneau « Avant l'activation » du parcours.
 */
export function ActivationIssues({
  issues,
  tone,
  sequenceId,
  triggerQuizId,
  onNavigate,
}: {
  issues: readonly SequenceIssue[];
  tone: "blocking" | "warning";
  sequenceId: string;
  triggerQuizId: string | null;
  /** Appelé avant de suivre un lien (fermer le dialogue). */
  onNavigate?: () => void;
}) {
  const Icon = tone === "blocking" ? CircleAlert : TriangleAlert;
  return (
    <ul className="divide-y text-sm">
      {issues.map((issue, index) => {
        const target = issueTarget(issue, sequenceId, triggerQuizId);
        return (
          <li key={`${issue.field}-${issue.stepId ?? ""}-${index}`} className="flex items-start gap-3 py-2.5">
            <Icon
              className={
                tone === "blocking" ? "mt-0.5 size-4 shrink-0 text-destructive" : "mt-0.5 size-4 shrink-0 text-warning"
              }
              strokeWidth={1.75}
              aria-hidden
            />
            <span className="min-w-0 flex-1">{issue.message}</span>
            {target?.kind === "href" ? (
              <Link href={target.href} className={LINK_CLASS} onClick={() => onNavigate?.()}>
                {tone === "blocking" ? "Corriger" : "Voir"}
              </Link>
            ) : target?.kind === "anchor" ? (
              <button
                type="button"
                className={LINK_CLASS}
                onClick={() => {
                  onNavigate?.();
                  focusAnchor(target.id);
                }}
              >
                {tone === "blocking" ? "Corriger" : "Voir"}
              </button>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
