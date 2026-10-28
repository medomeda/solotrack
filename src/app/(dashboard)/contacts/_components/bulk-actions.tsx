"use client";

import { useRef, useState } from "react";

import { useRouter } from "next/navigation";

import { ArrowRightLeft, ChevronDown, Tag } from "lucide-react";
import { toast } from "sonner";

import { ColorDot } from "@/components/color-dot";
import { Button } from "@/components/ui/button";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import type { Result } from "@/lib/result";
import { bulkAddTagAction, bulkChangeStageAction } from "@/server/actions/contact-bulk";
import type { ContactFilters } from "@/server/schemas/contact-filters";
import type { BulkResult, StageOption, TagOption } from "@/server/services/contact-types";

import { ConfirmActionDialog } from "./confirm-action-dialog";
import { formatCount, pluralize } from "./contact-list-helpers";

/** Portée d'une action groupée : les lignes cochées, ou tous les contacts du filtre (avec le nombre affiché). */
export type BulkScopeChoice =
  | { kind: "ids"; ids: string[] }
  | { kind: "filter"; filters: ContactFilters; count: number };

type PendingAction = { type: "tag"; option: TagOption } | { type: "stage"; option: StageOption };

type BulkActionsProps = {
  scope: BulkScopeChoice;
  stages: StageOption[];
  tags: TagOption[];
  /** Appelé après un succès : la sélection est vidée par le parent. */
  onDone: () => void;
  /** Appelé quand le résultat a changé côté serveur : la sélection de filtre n'est plus fiable. */
  onStale: () => void;
};

function scopeCount(scope: BulkScopeChoice): number {
  return scope.kind === "ids" ? scope.ids.length : scope.count;
}

function describeResult(result: BulkResult): string {
  const modified = `${formatCount(result.affected)} ${pluralize(result.affected, "contact modifié", "contacts modifiés")}`;
  return result.skipped > 0 ? `${modified}, ${formatCount(result.skipped)} déjà à jour` : modified;
}

/** Boutons « Ajouter une étiquette » et « Changer l'étape » appliqués à la sélection. */
export function BulkActions({ scope, stages, tags, onDone, onStale }: BulkActionsProps) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);
  const inFlight = useRef<boolean>(false);
  const [confirming, setConfirming] = useState<PendingAction | null>(null);
  const [isTagPickerOpen, setIsTagPickerOpen] = useState(false);
  const [isStagePickerOpen, setIsStagePickerOpen] = useState(false);

  const count = scopeCount(scope);
  const needsConfirmation = scope.kind === "filter" || count > 1;

  async function run(action: PendingAction) {
    if (inFlight.current) return;
    inFlight.current = true;
    setIsPending(true);

    const wire =
      scope.kind === "ids"
        ? { kind: "ids" as const, ids: scope.ids }
        : { kind: "filter" as const, query: scope.filters, expectedCount: scope.count };

    let result: Result<BulkResult>;
    try {
      result =
        action.type === "tag"
          ? await bulkAddTagAction({ tagId: action.option.id, scope: wire })
          : await bulkChangeStageAction({ stageId: action.option.id, scope: wire });
    } catch {
      result = { success: false, error: "Connexion interrompue", code: "INTERNAL" };
    }

    inFlight.current = false;
    setIsPending(false);

    if (result.success) {
      setConfirming(null);
      toast.success(describeResult(result.data));
      onDone();
      router.refresh();
      return;
    }

    setConfirming(null);
    if (result.code === "VALIDATION" && result.details?.currentCount !== undefined) {
      const current = result.details.currentCount;
      toast.error(
        `La liste a changé : ${formatCount(current)} ${pluralize(current, "contact correspond", "contacts correspondent")} maintenant à ces filtres au lieu de ${formatCount(count)}. Rechargez la liste puis recommencez.`,
      );
      onStale();
      router.refresh();
      return;
    }
    if (result.code === "VALIDATION" && scope.kind === "filter") {
      toast.error("Cette action porte sur trop de contacts. Affinez les filtres puis recommencez.");
      return;
    }
    toast.error(messageFor(result.code, action));
    if (result.code === "NOT_FOUND") router.refresh();
  }

  function request(action: PendingAction) {
    if (needsConfirmation) {
      setConfirming(action);
      return;
    }
    void run(action);
  }

  const confirmCopy = confirming ? describeConfirmation(confirming, scope) : null;

  return (
    <>
      <Popover open={isTagPickerOpen} onOpenChange={setIsTagPickerOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="cursor-pointer" disabled={isPending}>
            {isPending && confirming === null ? <Spinner aria-label="Traitement en cours" /> : <Tag />}
            Ajouter une étiquette
            <ChevronDown />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-0">
          <Command>
            <CommandInput placeholder="Chercher une étiquette" aria-label="Chercher une étiquette" />
            <CommandList>
              <CommandEmpty>Aucune étiquette trouvée.</CommandEmpty>
              <CommandGroup>
                {tags.map((tag) => (
                  <CommandItem
                    key={tag.id}
                    value={tag.name}
                    className="cursor-pointer"
                    onSelect={() => {
                      setIsTagPickerOpen(false);
                      request({ type: "tag", option: tag });
                    }}
                  >
                    <ColorDot color={tag.color} />
                    <span className="truncate">{tag.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      <Popover open={isStagePickerOpen} onOpenChange={setIsStagePickerOpen}>
        <PopoverTrigger asChild>
          <Button type="button" variant="outline" size="sm" className="cursor-pointer" disabled={isPending}>
            <ArrowRightLeft />
            Changer l'étape
            <ChevronDown />
          </Button>
        </PopoverTrigger>
        <PopoverContent align="start" className="w-64 p-0">
          <Command>
            <CommandList>
              <CommandEmpty>Aucune étape configurée.</CommandEmpty>
              <CommandGroup>
                {stages.map((stage) => (
                  <CommandItem
                    key={stage.id}
                    value={stage.name}
                    className="cursor-pointer"
                    onSelect={() => {
                      setIsStagePickerOpen(false);
                      request({ type: "stage", option: stage });
                    }}
                  >
                    <ColorDot color={stage.color} />
                    <span className="truncate">{stage.name}</span>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>

      {confirmCopy && confirming ? (
        <ConfirmActionDialog
          open
          onOpenChange={(open) => {
            if (!open) setConfirming(null);
          }}
          title={confirmCopy.title}
          description={confirmCopy.description}
          confirmLabel={confirmCopy.confirmLabel}
          isPending={isPending}
          onConfirm={() => void run(confirming)}
        />
      ) : null}
    </>
  );
}

function messageFor(code: string | undefined, action: PendingAction): string {
  switch (code) {
    case "FORBIDDEN":
      return "Votre rôle ne permet pas de modifier des contacts.";
    case "UNAUTHORIZED":
      return "Votre session a expiré. Reconnectez-vous puis réessayez.";
    case "NOT_FOUND":
      return action.type === "tag"
        ? "Cette étiquette n'existe plus ou des contacts ont été supprimés. La liste a été rechargée."
        : "Cette étape n'existe plus ou des contacts ont été supprimés. La liste a été rechargée.";
    default:
      return "L'action a échoué. Aucun contact n'a été modifié. Réessayez dans un instant.";
  }
}

function describeConfirmation(
  action: PendingAction,
  scope: BulkScopeChoice,
): { title: string; description: string; confirmLabel: string } {
  const count = scopeCount(scope);
  const contacts = `${formatCount(count)} ${pluralize(count, "contact", "contacts")}`;
  const scopeSentence =
    scope.kind === "filter"
      ? "Tous les contacts qui correspondent aux filtres actuels sont concernés, y compris ceux des autres pages. "
      : "";

  if (action.type === "tag") {
    return {
      title: `Ajouter l'étiquette ${action.option.name} à ${contacts} ?`,
      description: `${scopeSentence}Les contacts qui portent déjà cette étiquette resteront inchangés.`,
      confirmLabel: "Ajouter l'étiquette",
    };
  }
  return {
    title: `Passer ${contacts} à l'étape ${action.option.name} ?`,
    description: `${scopeSentence}Une Activité « changement d'étape » sera ajoutée à chaque fiche modifiée. Les contacts déjà à cette étape resteront inchangés.`,
    confirmLabel: "Changer l'étape",
  };
}
