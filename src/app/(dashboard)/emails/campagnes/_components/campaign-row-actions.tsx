"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { BookmarkPlus, Copy, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { describeEmailError } from "@/lib/email-ui";
import { deleteCampaignAction, duplicateCampaignAction } from "@/server/actions/email-campaigns";
import type { CampaignSummary } from "@/server/services/email-campaigns";

import { SaveAsTemplateDialog } from "./save-as-template-dialog";

/** Texte d'impact d'une suppression (annoncé avant de confirmer). */
export function deletionDescription(name: string, isDraft: boolean): string {
  return isDraft
    ? `Le brouillon « ${name} » sera supprimé définitivement.`
    : `La campagne « ${name} » et la liste de ses messages seront supprimées définitivement, avec leurs statistiques. Les Activités « E-mail envoyé » restent sur les fiches des contacts.`;
}

/** Duplication et suppression d'une Campagne, partagées entre la liste et la page de suivi. */
export function useCampaignActions(campaign: Pick<CampaignSummary, "id" | "name" | "status">) {
  const router = useRouter();
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function duplicate() {
    if (isPending) return;
    setIsPending(true);
    const result = await duplicateCampaignAction({ campaignId: campaign.id });
    setIsPending(false);
    if (result.success) {
      toast.success("Brouillon créé : mettez à jour le contenu et les destinataires");
      router.push(`/emails/campagnes/${result.data.id}`);
    } else {
      toast.error(describeEmailError(result));
    }
  }

  async function confirmDelete(redirectTo?: string) {
    setIsPending(true);
    setError(null);
    const result = await deleteCampaignAction({ campaignId: campaign.id });
    setIsPending(false);
    if (result.success) {
      setIsDeleteOpen(false);
      toast.success("Campagne supprimée");
      if (redirectTo) router.push(redirectTo);
      else router.refresh();
    } else {
      setError(describeEmailError(result));
    }
  }

  return {
    isPending,
    error,
    isDeleteOpen,
    openDelete: () => {
      setError(null);
      setIsDeleteOpen(true);
    },
    setIsDeleteOpen,
    duplicate,
    confirmDelete,
  };
}

/** Menu d'actions d'une Campagne de la liste ; les entrées dépendent du rôle et du statut. */
export function CampaignRowActions({
  campaign,
  canWrite,
  canAdmin,
}: {
  campaign: CampaignSummary;
  canWrite: boolean;
  canAdmin: boolean;
}) {
  const actions = useCampaignActions(campaign);
  const [isSaveTemplateOpen, setIsSaveTemplateOpen] = useState(false);
  const canDelete = canAdmin && campaign.status !== "sending";

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="cursor-pointer max-md:size-11"
            aria-label={`Actions sur ${campaign.name}`}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem asChild className="cursor-pointer max-md:min-h-11">
            <Link href={`/emails/campagnes/${campaign.id}`}>
              <Pencil />
              {campaign.status === "draft" && canWrite ? "Modifier" : "Ouvrir"}
            </Link>
          </DropdownMenuItem>
          {canWrite ? (
            <DropdownMenuItem
              className="cursor-pointer max-md:min-h-11"
              disabled={actions.isPending}
              onSelect={() => void actions.duplicate()}
            >
              <Copy />
              Dupliquer
            </DropdownMenuItem>
          ) : null}
          {canWrite ? (
            <DropdownMenuItem className="cursor-pointer max-md:min-h-11" onSelect={() => setIsSaveTemplateOpen(true)}>
              <BookmarkPlus />
              Enregistrer comme Modèle
            </DropdownMenuItem>
          ) : null}
          {canDelete ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                className="cursor-pointer max-md:min-h-11"
                onSelect={actions.openDelete}
              >
                <Trash2 />
                Supprimer
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <DeleteConfirmationDialog
        open={actions.isDeleteOpen}
        onOpenChange={actions.setIsDeleteOpen}
        title="Supprimer cette campagne ?"
        description={deletionDescription(campaign.name, campaign.status === "draft")}
        confirmLabel="Supprimer définitivement"
        isPending={actions.isPending}
        errorMessage={actions.error}
        onConfirm={() => void actions.confirmDelete()}
      />
      {canWrite ? (
        <SaveAsTemplateDialog
          campaignId={campaign.id}
          defaultName={campaign.name}
          open={isSaveTemplateOpen}
          onOpenChange={setIsSaveTemplateOpen}
        />
      ) : null}
    </>
  );
}
