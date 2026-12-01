"use client";

import { createContext, type ReactNode, useContext, useTransition } from "react";

import { useRouter } from "next/navigation";

import { type DashboardPeriodKind, serializeDashboardPeriod } from "@/server/schemas/dashboard-period";

type PeriodNavigation = {
  isPending: boolean;
  navigate: (next: { kind: DashboardPeriodKind; from: string; to: string }) => void;
};

const PeriodNavigationContext = createContext<PeriodNavigation | null>(null);

/** Partage le changement de période entre le sélecteur et le contenu (atténué pendant le chargement). */
export function PeriodNavigationProvider({
  children,
  basePath = "/tableau-de-bord",
}: {
  children: ReactNode;
  /** Page qui porte la période dans son adresse (tableau de bord par défaut). */
  basePath?: string;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  function navigate(next: { kind: DashboardPeriodKind; from: string; to: string }) {
    const query = serializeDashboardPeriod(next).toString();
    startTransition(() => router.push(query ? `${basePath}?${query}` : basePath, { scroll: false }));
  }

  return <PeriodNavigationContext value={{ isPending, navigate }}>{children}</PeriodNavigationContext>;
}

export function usePeriodNavigation(): PeriodNavigation {
  const value = useContext(PeriodNavigationContext);
  if (!value) throw new Error("usePeriodNavigation hors de PeriodNavigationProvider");
  return value;
}

/** Contenu dépendant de la période : atténué, sans changer de taille, pendant la mise à jour. */
export function PeriodContent({ children }: { children: ReactNode }) {
  const { isPending } = usePeriodNavigation();
  return (
    <div
      aria-busy={isPending}
      className={`space-y-8 transition-opacity duration-200 ${isPending ? "pointer-events-none opacity-60" : ""}`}
    >
      {children}
    </div>
  );
}
