"use client";

import { SquarePen } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import type { StarterTemplateSummary } from "@/server/email/starter-templates";

import { useCreateFromTemplate } from "./use-create-from-template";

/** « Utiliser » un Modèle de départ (éditeur, admin) : crée un brouillon et ouvre l'éditeur. Masqué en lecture seule par le parent. */
export function UseStarterButton({ starter }: { starter: Pick<StarterTemplateSummary, "key" | "name"> }) {
  const { isUsing, use } = useCreateFromTemplate({ kind: "starter", key: starter.key, name: starter.name });

  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      className="shrink-0 cursor-pointer max-md:h-11"
      disabled={isUsing}
      aria-label={`Utiliser le Modèle de départ ${starter.name}`}
      onClick={() => void use()}
    >
      {isUsing ? <Spinner aria-label="Création du brouillon en cours" /> : <SquarePen />}
      Utiliser
    </Button>
  );
}
