"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { createPipelineStageAction, reorderPipelineStagesAction } from "@/server/actions/pipeline-stages";
import { DEFAULT_STAGE_COLOR } from "@/server/schemas/pipeline-stages";
import type { StageWithCount } from "@/server/services/contact-types";

import { StageRow } from "./stage-row";

/** Création, renommage, couleur, ordre et suppression des étapes (admin uniquement en écriture). */
export function StagesManager({ stages, canConfigure }: { stages: StageWithCount[]; canConfigure: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [color, setColor] = useState(DEFAULT_STAGE_COLOR);
  const [isCreating, setIsCreating] = useState(false);
  const [isReordering, setIsReordering] = useState(false);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isCreating) return;
    setIsCreating(true);
    const result = await createPipelineStageAction({ name, color });
    setIsCreating(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success("Étape créée");
    setName("");
    router.refresh();
  }

  async function move(stageId: string, direction: -1 | 1) {
    if (isReordering) return;
    const index = stages.findIndex((stage) => stage.id === stageId);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= stages.length) return;

    const orderedIds = stages.map((stage) => stage.id);
    [orderedIds[index], orderedIds[target]] = [orderedIds[target], orderedIds[index]];

    setIsReordering(true);
    const result = await reorderPipelineStagesAction({ orderedIds });
    setIsReordering(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {canConfigure ? (
        <form onSubmit={create} className="flex flex-wrap items-end gap-3 rounded-lg border p-3">
          <div className="grid flex-1 gap-1.5">
            <Label htmlFor="new-stage-name">Nom de l'étape</Label>
            <Input
              id="new-stage-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={60}
              required
              autoComplete="off"
              placeholder="Ex. Rendez-vous pris"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="new-stage-color">Couleur</Label>
            <Input
              id="new-stage-color"
              type="color"
              value={color}
              onChange={(event) => setColor(event.target.value)}
              className="w-16 cursor-pointer p-1"
            />
          </div>
          <Button type="submit" className="cursor-pointer" disabled={isCreating}>
            {isCreating ? <Spinner aria-label="Création en cours" /> : <Plus />}
            Ajouter l'étape
          </Button>
        </form>
      ) : null}

      {stages.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Aucune étape. {canConfigure ? "Créez la première étape ci-dessus." : "Un administrateur doit en créer une."}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {stages.map((stage, index) => (
            <StageRow
              key={stage.id}
              stage={stage}
              canConfigure={canConfigure}
              canMoveUp={index > 0}
              canMoveDown={index < stages.length - 1}
              isLastStage={stages.length === 1}
              isBusy={isReordering}
              onMove={(direction) => void move(stage.id, direction)}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
