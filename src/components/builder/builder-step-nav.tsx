import type { ReactNode } from "react";

import Link from "next/link";

import { cn } from "@/lib/utils";

export type BuilderStepItem = {
  readonly key: string;
  readonly label: string;
  readonly isActive: boolean;
  /** Lien (aperçu, une page par étape) ou action locale (constructeur réel, une seule page). */
  readonly href?: string;
  readonly onSelect?: () => void;
  /** Nombre de problèmes bloquants rattachés à l'étape (pastille d'avertissement). */
  readonly issueCount?: number;
};

const STEP_CLASS =
  "-mb-px flex shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3 py-2.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring";

/**
 * Étapes d'un constructeur de lead magnet, dans l'ordre où on les remplit : la dernière est toujours la publication.
 * `trailing` : lien à part (Statistiques), qui n'a de sens qu'une fois publié.
 */
export function BuilderStepNav({
  steps,
  label,
  trailing,
}: {
  steps: readonly BuilderStepItem[];
  label: string;
  trailing?: ReactNode;
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b">
      <ol className="flex gap-1 overflow-x-auto">
        {steps.map((step, index) => {
          const content = (
            <>
              <span
                aria-hidden
                className={cn(
                  "flex size-5 items-center justify-center rounded-full border text-xs tabular-nums",
                  step.isActive && "border-primary bg-primary text-primary-foreground",
                )}
              >
                {index + 1}
              </span>
              {step.label}
              {step.issueCount ? (
                <span className="inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-warning-subtle px-1 font-medium text-warning text-xs tabular-nums">
                  {step.issueCount}
                  <span className="sr-only"> problème{step.issueCount > 1 ? "s" : ""} à corriger</span>
                </span>
              ) : null}
            </>
          );
          const className = cn(
            STEP_CLASS,
            step.isActive
              ? "border-primary font-medium text-foreground"
              : "border-transparent text-muted-foreground hover:text-foreground",
          );
          return (
            <li key={step.key}>
              {step.href ? (
                <Link href={step.href} aria-current={step.isActive ? "step" : undefined} className={className}>
                  {content}
                </Link>
              ) : (
                <button
                  type="button"
                  aria-current={step.isActive ? "step" : undefined}
                  onClick={step.onSelect}
                  className={className}
                >
                  {content}
                </button>
              )}
            </li>
          );
        })}
      </ol>
      {trailing}
    </nav>
  );
}

/** Lien à droite des étapes (Statistiques), même soulignement que l'étape active. */
export function BuilderTrailingLink({
  href,
  isActive,
  children,
}: {
  href: string;
  isActive: boolean;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={isActive ? "page" : undefined}
      className={cn(
        "-mb-px cursor-pointer border-b-2 px-3 py-2.5 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
        isActive
          ? "border-primary font-medium text-foreground"
          : "border-transparent text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </Link>
  );
}
