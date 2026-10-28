import type { ReactNode } from "react";

import { BuilderShell } from "../../../_components/builder-shell";
import { MockButton } from "../../../_components/mock-button";
import { StatusBadge } from "../../../_components/status-badge";

export const FORM_STEPS = [
  { href: "/apercu/lead-magnets/formulaire", label: "Champs" },
  { href: "/apercu/lead-magnets/formulaire/apres-envoi", label: "Après l'envoi" },
  { href: "/apercu/lead-magnets/formulaire/publication", label: "Publication" },
] as const;

/** Constructeur du formulaire d'opt-in : même en-tête et mêmes étapes sur tous ses écrans. */
export function FormShell({ children }: { children: ReactNode }) {
  return (
    <BuilderShell
      title="Formulaire de contact du site"
      typeLabel="Formulaire d'opt-in"
      description={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge status="Actif" />
          <span>Capture rapide, sans logique de scoring.</span>
        </span>
      }
      actions={
        <MockButton variant="outline" message="Aperçu : ouvrira le formulaire tel que le voit un visiteur.">
          Voir le formulaire
        </MockButton>
      }
      steps={FORM_STEPS}
      statsHref="/apercu/lead-magnets/formulaire/statistiques"
    >
      {children}
    </BuilderShell>
  );
}
