"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { toast } from "sonner";

import { describeTemplateError } from "@/lib/email-ui";
import { createCampaignFromStarterAction, createCampaignFromTemplateAction } from "@/server/actions/email-templates";
import type { StarterKey } from "@/server/email/starter-templates";

/** Modèle à utiliser ou à prévisualiser : un Modèle de départ (clé) ou un Modèle du workspace (identifiant). */
export type TemplateSource =
  | { kind: "starter"; key: StarterKey; name: string }
  | { kind: "template"; id: string; name: string };

/**
 * « Utiliser » un Modèle (éditeur, admin) : crée un brouillon puis ouvre l'éditeur. Partagé par les boutons des cartes
 * et par le dialogue d'aperçu, pour un comportement identique (messages, rechargement si le Modèle a disparu).
 */
export function useCreateFromTemplate(source: TemplateSource) {
  const router = useRouter();
  const [isUsing, setIsUsing] = useState(false);

  async function use() {
    if (isUsing) return;
    setIsUsing(true);
    const result =
      source.kind === "starter"
        ? await createCampaignFromStarterAction({ starterKey: source.key })
        : await createCampaignFromTemplateAction({ templateId: source.id });
    if (result.success) {
      toast.success(
        source.kind === "starter"
          ? `Brouillon créé depuis le Modèle de départ « ${source.name} »`
          : `Brouillon créé depuis le Modèle « ${source.name} »`,
      );
      router.push(`/emails/campagnes/${result.data.id}`);
      return;
    }
    setIsUsing(false);
    if (source.kind === "template") {
      toast.error(describeTemplateError(result));
      return;
    }
    // Clé inconnue (Modèle de départ retiré entre-temps) : le serveur répond `VALIDATION`
    const isGone = result.code === "VALIDATION" || result.code === "NOT_FOUND";
    toast.error(
      isGone ? "Ce Modèle de départ n'est plus disponible : rechargez la page." : describeTemplateError(result),
    );
    if (isGone) router.refresh();
  }

  return { isUsing, use };
}
