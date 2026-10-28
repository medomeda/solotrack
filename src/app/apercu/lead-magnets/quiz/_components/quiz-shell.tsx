import type { ReactNode } from "react";

import { BuilderShell } from "../../../_components/builder-shell";
import { MockButton } from "../../../_components/mock-button";
import { StatusBadge } from "../../../_components/status-badge";

export const QUIZ_STEPS = [
  { href: "/apercu/lead-magnets/quiz", label: "Questions" },
  { href: "/apercu/lead-magnets/quiz/resultats", label: "Résultats" },
  { href: "/apercu/lead-magnets/quiz/capture", label: "Capture" },
  { href: "/apercu/lead-magnets/quiz/publication", label: "Publication" },
] as const;

/** Constructeur du quiz : même en-tête et mêmes étapes sur tous ses écrans. */
export function QuizShell({ children }: { children: ReactNode }) {
  return (
    <BuilderShell
      title="Quiz Talent Impact"
      typeLabel="Quiz"
      description={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge status="Actif" />
          <span>Écrit directement dans le CRM : il remplace le webhook n8n actuel.</span>
        </span>
      }
      actions={
        <MockButton variant="outline" message="Aperçu : ouvrira le quiz tel que le voit une visiteuse.">
          Voir le quiz
        </MockButton>
      }
      steps={QUIZ_STEPS}
      statsHref="/apercu/lead-magnets/quiz/statistiques"
    >
      {children}
    </BuilderShell>
  );
}
