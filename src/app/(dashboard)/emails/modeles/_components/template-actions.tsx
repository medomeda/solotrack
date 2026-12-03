"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { MoreHorizontal, Pencil, SquarePen, Trash2 } from "lucide-react";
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
import { Spinner } from "@/components/ui/spinner";
import { describeTemplateError, formatNumber, plural } from "@/lib/email-ui";
import { createCampaignFromTemplateAction, deleteTemplateAction } from "@/server/actions/email-templates";

import { RenameTemplateDialog } from "./rename-template-dialog";

/** Impact d'une suppression, annoncé avant de confirmer : les Campagnes créées depuis le Modèle restent intactes. */
export function templateDeletionDescription(name: string, usageCount: number): string {
  const impact =
    usageCount === 0
      ? "Aucune campagne n'a été créée depuis ce Modèle."
      : `Utilisé dans ${formatNumber(usageCount)} ${plural(usageCount, "campagne : elle ne sera pas modifiée", "campagnes : elles ne seront pas modifiées")}.`;
  return `Le Modèle « ${name} » sera supprimé définitivement. ${impact}`;
}

/** « Utiliser » (éditeur, admin), puis Renommer (éditeur, admin) et Supprimer (admin) dans un menu. Le parent masque le tout en lecture seule. */
export function TemplateActions({
  template,
  canDelete,
}: {
  template: { id: string; name: string; usageCount: number };
  canDelete: boolean;
}) {
  const router = useRouter();
  const [isUsing, setIsUsing] = useState(false);
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  async function use() {
    if (isUsing) return;
    setIsUsing(true);
    const result = await createCampaignFromTemplateAction({ templateId: template.id });
    if (result.success) {
      toast.success(`Brouillon créé depuis le Modèle « ${template.name} »`);
      router.push(`/emails/campagnes/${result.data.id}`);
      return;
    }
    setIsUsing(false);
    toast.error(describeTemplateError(result));
  }

  async function confirmDelete() {
    setIsDeleting(true);
    setDeleteError(null);
    const result = await deleteTemplateAction({ templateId: template.id });
    setIsDeleting(false);
    if (!result.success) {
      setDeleteError(describeTemplateError(result));
      return;
    }
    setIsDeleteOpen(false);
    toast.success("Modèle supprimé");
    router.refresh();
  }

  return (
    <div className="flex shrink-0 items-center gap-1">
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="cursor-pointer max-md:h-11"
        disabled={isUsing}
        aria-label={`Utiliser le Modèle ${template.name}`}
        onClick={() => void use()}
      >
        {isUsing ? <Spinner aria-label="Création du brouillon en cours" /> : <SquarePen />}
        Utiliser
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon-sm"
            className="cursor-pointer max-md:size-11"
            aria-label={`Autres actions sur ${template.name}`}
          >
            <MoreHorizontal />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem className="cursor-pointer max-md:min-h-11" onSelect={() => setIsRenameOpen(true)}>
            <Pencil />
            Renommer
          </DropdownMenuItem>
          {canDelete ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                className="cursor-pointer max-md:min-h-11"
                onSelect={() => {
                  setDeleteError(null);
                  setIsDeleteOpen(true);
                }}
              >
                <Trash2 />
                Supprimer
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>

      <RenameTemplateDialog
        templateId={template.id}
        currentName={template.name}
        open={isRenameOpen}
        onOpenChange={setIsRenameOpen}
      />
      <DeleteConfirmationDialog
        open={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
        title="Supprimer ce Modèle ?"
        description={templateDeletionDescription(template.name, template.usageCount)}
        confirmLabel="Supprimer définitivement"
        isPending={isDeleting}
        errorMessage={deleteError}
        onConfirm={() => void confirmDelete()}
      />
    </div>
  );
}
