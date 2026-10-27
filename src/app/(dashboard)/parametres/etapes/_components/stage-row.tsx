"use client";

import { useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { deletePipelineStageAction, updatePipelineStageAction } from "@/server/actions/pipeline-stages";
import type { StageWithCount } from "@/server/services/contact-types";

type StageRowProps = {
  stage: StageWithCount;
  canConfigure: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  isLastStage: boolean;
  isBusy: boolean;
  onMove: (direction: -1 | 1) => void;
};

export function StageRow({ stage, canConfigure, canMoveUp, canMoveDown, isLastStage, isBusy, onMove }: StageRowProps) {
  const router = useRouter();
  const [name, setName] = useState(stage.name);
  const [color, setColor] = useState(stage.color);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => {
    setName(stage.name);
    setColor(stage.color);
  }, [stage.name, stage.color]);

  const isDirty = name.trim() !== stage.name || color !== stage.color;
  const deleteBlocked = stage.contactCount > 0 || isLastStage;

  async function save() {
    if (isSaving || !isDirty) return;
    setIsSaving(true);
    const result = await updatePipelineStageAction({ id: stage.id, name, color });
    setIsSaving(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success("Étape mise à jour");
    router.refresh();
  }

  async function confirmDelete() {
    setIsDeleting(true);
    setDeleteError(null);
    const result = await deletePipelineStageAction({ id: stage.id });
    if (!result.success) {
      setIsDeleting(false);
      setDeleteError(result.error);
      return;
    }
    setIsDeleting(false);
    setIsDeleteOpen(false);
    toast.success("Étape supprimée");
    router.refresh();
  }

  return (
    <li className="flex flex-wrap items-center gap-3 p-3">
      <Input
        type="color"
        aria-label={`Couleur de l'étape ${stage.name}`}
        value={color}
        onChange={(event) => setColor(event.target.value)}
        disabled={!canConfigure || isSaving}
        className="h-8 w-10 shrink-0 cursor-pointer rounded-md p-0.5"
      />

      <div className="grid min-w-40 flex-1 gap-1">
        <Label htmlFor={`stage-name-${stage.id}`} className="sr-only">
          Nom de l'étape {stage.name}
        </Label>
        <Input
          id={`stage-name-${stage.id}`}
          value={name}
          onChange={(event) => setName(event.target.value)}
          maxLength={60}
          disabled={!canConfigure || isSaving}
          required
        />
      </div>

      <span className="text-muted-foreground text-xs tabular-nums whitespace-nowrap">
        {stage.contactCount} {stage.contactCount > 1 ? "contacts" : "contact"}
      </span>

      {canConfigure ? (
        <div className="flex items-center gap-1">
          {isDirty ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer"
              onClick={() => void save()}
              disabled={isSaving}
            >
              {isSaving ? <Spinner aria-label="Enregistrement en cours" /> : null}
              Enregistrer
            </Button>
          ) : null}
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="cursor-pointer"
            aria-label={`Monter l'étape ${stage.name}`}
            onClick={() => onMove(-1)}
            disabled={!canMoveUp || isBusy}
          >
            <ArrowUp />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="cursor-pointer"
            aria-label={`Descendre l'étape ${stage.name}`}
            onClick={() => onMove(1)}
            disabled={!canMoveDown || isBusy}
          >
            <ArrowDown />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            className="cursor-pointer text-destructive"
            aria-label={`Supprimer l'étape ${stage.name}`}
            onClick={() => {
              setDeleteError(null);
              setIsDeleteOpen(true);
            }}
            disabled={deleteBlocked}
          >
            <Trash2 />
          </Button>
        </div>
      ) : null}

      {deleteBlocked ? (
        <p className="w-full text-muted-foreground text-xs">
          {isLastStage
            ? "Dernière étape : elle ne peut pas être supprimée."
            : `${stage.contactCount} contact(s) rattaché(s) : déplacez-les vers une autre étape pour pouvoir supprimer celle-ci.`}
        </p>
      ) : null}

      <DeleteConfirmationDialog
        open={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
        title="Supprimer cette étape ?"
        description={`« ${stage.name} » sera supprimée définitivement du parcours commercial.`}
        isPending={isDeleting}
        errorMessage={deleteError}
        onConfirm={() => void confirmDelete()}
      />
    </li>
  );
}
