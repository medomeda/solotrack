"use client";

import { usePathname } from "next/navigation";

import { BuilderStepNav, BuilderTrailingLink } from "@/components/builder/builder-step-nav";

export type BuilderStep = { readonly href: string; readonly label: string };

/**
 * Étapes d'un constructeur de l'aperçu (une page par étape) : rendu partagé avec le constructeur réel
 * (`src/components/builder/builder-step-nav.tsx`), état actif déduit de l'adresse.
 */
export function BuilderSteps({
  steps,
  statsHref,
  label,
}: {
  steps: readonly BuilderStep[];
  statsHref: string;
  label: string;
}) {
  const pathname = usePathname();
  return (
    <BuilderStepNav
      label={label}
      steps={steps.map((step) => ({
        key: step.href,
        label: step.label,
        href: step.href,
        isActive: pathname === step.href,
      }))}
      trailing={
        <BuilderTrailingLink href={statsHref} isActive={pathname === statsHref}>
          Statistiques
        </BuilderTrailingLink>
      }
    />
  );
}
