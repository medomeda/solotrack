"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { cn } from "@/lib/utils";

export type BuilderStep = { readonly href: string; readonly label: string };

/**
 * Étapes d'un constructeur de lead magnet, dans l'ordre où on les remplit : la dernière est toujours la publication.
 * Les statistiques sont à part : elles n'ont de sens qu'une fois publié.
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
  const statsActive = pathname === statsHref;
  return (
    <nav aria-label={label} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-b">
      <ol className="flex gap-1 overflow-x-auto">
        {steps.map((step, index) => {
          const isActive = pathname === step.href;
          return (
            <li key={step.href}>
              <Link
                href={step.href}
                aria-current={isActive ? "step" : undefined}
                className={cn(
                  "-mb-px flex shrink-0 cursor-pointer items-center gap-2 border-b-2 px-3 py-2.5 text-sm transition-colors",
                  isActive
                    ? "border-primary font-medium text-foreground"
                    : "border-transparent text-muted-foreground hover:text-foreground",
                )}
              >
                <span
                  aria-hidden
                  className={cn(
                    "flex size-5 items-center justify-center rounded-full border text-xs tabular-nums",
                    isActive && "border-primary bg-primary text-primary-foreground",
                  )}
                >
                  {index + 1}
                </span>
                {step.label}
              </Link>
            </li>
          );
        })}
      </ol>
      <Link
        href={statsHref}
        aria-current={statsActive ? "page" : undefined}
        className={cn(
          "-mb-px cursor-pointer border-b-2 px-3 py-2.5 text-sm transition-colors",
          statsActive
            ? "border-primary font-medium text-foreground"
            : "border-transparent text-muted-foreground hover:text-foreground",
        )}
      >
        Statistiques
      </Link>
    </nav>
  );
}
