"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { SquarePen } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { describeTemplateError } from "@/lib/email-ui";
import { createCampaignFromStarterAction } from "@/server/actions/email-templates";
import type { StarterTemplateSummary } from "@/server/email/starter-templates";

/** « Utiliser » un Modèle de départ (éditeur, admin) : crée un brouillon et ouvre l'éditeur. Masqué en lecture seule par le parent. */
export function UseStarterButton({ starter }: { starter: Pick<StarterTemplateSummary, "key" | "name"> }) {
  const router = useRouter();
  const [isUsing, setIsUsing] = useState(false);

  async function use() {
    if (isUsing) return;
    setIsUsing(true);
    const result = await createCampaignFromStarterAction({ starterKey: starter.key });
    if (result.success) {
      toast.success(`Brouillon créé depuis le Modèle de départ « ${starter.name} »`);
      router.push(`/emails/campagnes/${result.data.id}`);
      return;
    }
    setIsUsing(false);
    // Clé inconnue (Modèle de départ retiré entre-temps) : le serveur répond `VALIDATION`
    const isGone = result.code === "VALIDATION" || result.code === "NOT_FOUND";
    toast.error(
      isGone ? "Ce Modèle de départ n'est plus disponible : rechargez la page." : describeTemplateError(result),
    );
    if (isGone) router.refresh();
  }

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
