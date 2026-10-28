import type { ReactNode } from "react";

import Link from "next/link";

import { Button } from "@/components/ui/button";
import { COURSE_TITLE } from "@/mocks/courses";

import { BuilderShell } from "../../../_components/builder-shell";
import { StatusBadge } from "../../../_components/status-badge";

const BASE = "/apercu/formations/constructeur";

export const FORMATION_STEPS = [
  { href: BASE, label: "Plan et leçons" },
  { href: `${BASE}/prix`, label: "Prix et accès" },
  { href: `${BASE}/publication`, label: "Publication" },
] as const;

/** Constructeur d'une formation : même en-tête et mêmes étapes sur tous ses écrans. */
export function FormationShell({ children }: { children: ReactNode }) {
  return (
    <BuilderShell
      title={COURSE_TITLE}
      typeLabel="Formation"
      back={{ href: "/apercu/formations", label: "Formations" }}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge status="Publié" />
          <span>6 modules, 34 leçons</span>
        </span>
      }
      actions={
        <Button asChild variant="outline" className="cursor-pointer">
          <Link href="/apercu/formations/espace-apprenant">Voir comme un élève</Link>
        </Button>
      }
      steps={FORMATION_STEPS}
      statsHref={`${BASE}/statistiques`}
    >
      {children}
    </BuilderShell>
  );
}
