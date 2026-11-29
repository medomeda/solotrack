"use client";

import { TriangleAlert } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";

/** Erreur de chargement d'un écran Lead magnets (liste, constructeur, statistiques). */
export default function LeadMagnetsError({ retry }: { error: Error & { digest?: string }; retry: () => void }) {
  return (
    <Empty className="border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <TriangleAlert />
        </EmptyMedia>
        <EmptyTitle>Impossible d'afficher cet écran</EmptyTitle>
        <EmptyDescription>
          Une erreur est survenue lors du chargement. Vos données n'ont pas été modifiées.
        </EmptyDescription>
      </EmptyHeader>
      <EmptyContent>
        <Button className="cursor-pointer" onClick={() => retry()}>
          Réessayer
        </Button>
      </EmptyContent>
    </Empty>
  );
}
