import type { ReactNode } from "react";

import Link from "next/link";

import { ArrowLeft } from "lucide-react";

import { PageHeader } from "@/components/page-header";

import { type BuilderStep, BuilderSteps } from "./builder-steps";

type BuilderShellProps = {
  title: string;
  /** Le type de lead magnet, affiché au-dessus du titre : « Quiz », « Formulaire d'opt-in »… */
  typeLabel: string;
  /** Page de la liste à laquelle on revient. */
  back?: { href: string; label: string };
  description?: ReactNode;
  actions?: ReactNode;
  steps: readonly BuilderStep[];
  statsHref: string;
  children: ReactNode;
};

/** Coquille commune aux constructeurs (lead magnets, produits digitaux) : retour à la liste, titre, étapes, contenu de l'étape. */
export function BuilderShell({
  title,
  typeLabel,
  back = { href: "/apercu/lead-magnets", label: "Lead magnets" },
  description,
  actions,
  steps,
  statsHref,
  children,
}: BuilderShellProps) {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <Link
          href={back.href}
          className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
          {back.label}
        </Link>
        <div className="space-y-1">
          <p className="text-muted-foreground text-xs uppercase tracking-wide">{typeLabel}</p>
          <PageHeader title={title} description={description} actions={actions} />
        </div>
      </div>
      <BuilderSteps steps={steps} statsHref={statsHref} label={`Constructeur : ${typeLabel}`} />
      {children}
    </div>
  );
}
