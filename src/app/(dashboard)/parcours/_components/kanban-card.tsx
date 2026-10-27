"use client";

import Link from "next/link";

import { useDraggable } from "@dnd-kit/react";
import { GripVertical, MoreHorizontal } from "lucide-react";

import { ColorDot } from "@/components/color-dot";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { getDisplayName } from "@/lib/contact-format";
import { cn } from "@/lib/utils";
import type { KanbanContact, StageOption } from "@/server/services/contact-types";

const MAX_VISIBLE_TAGS = 3;

type KanbanCardProps = {
  contact: KanbanContact;
  stageId: string;
  stages: StageOption[];
  canWrite: boolean;
  onMove: (contactId: string, stageId: string) => void;
};

/**
 * Carte du Parcours commercial. Le glisser-déposer passe par la poignée `GripVertical` :
 * un clic sur le nom ouvre la fiche, et le menu « Changer l'étape » reste l'alternative sans souris.
 */
export function KanbanCard({ contact, stageId, stages, canWrite, onMove }: KanbanCardProps) {
  const { ref, handleRef, isDragging } = useDraggable({
    id: contact.id,
    disabled: !canWrite,
    data: { stageId },
  });
  const displayName = getDisplayName(contact);
  const visibleTags = contact.tags.slice(0, MAX_VISIBLE_TAGS);
  const hiddenTags = contact.tags.length - visibleTags.length;

  return (
    <li
      ref={ref}
      data-slot="kanban-card"
      className={cn("group list-none rounded-lg border bg-card p-3 shadow-sm", isDragging && "opacity-60 shadow-lg")}
    >
      <div className="flex items-start gap-1.5">
        {canWrite ? (
          <button
            ref={handleRef}
            type="button"
            aria-label={`Déplacer ${displayName}`}
            className="mt-0.5 cursor-grab rounded-sm text-muted-foreground/40 opacity-100 outline-none transition-opacity hover:text-muted-foreground focus-visible:text-foreground focus-visible:ring-2 focus-visible:ring-ring group-hover:text-muted-foreground active:cursor-grabbing"
          >
            <GripVertical className="size-4" aria-hidden />
          </button>
        ) : null}

        <div className="min-w-0 flex-1">
          <Link
            href={`/contacts/${contact.id}`}
            className="cursor-pointer break-words font-medium text-sm outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            {displayName}
          </Link>
          <p className="truncate text-muted-foreground text-xs">{contact.sourceName ?? "Origine inconnue"}</p>

          {visibleTags.length > 0 ? (
            <ul className="mt-2 flex flex-wrap gap-1">
              {visibleTags.map((tag) => (
                <li key={tag.id}>
                  <Badge variant="outline" className="gap-1.5 rounded-full px-2 py-0 text-xs">
                    <ColorDot color={tag.color} />
                    {tag.name}
                  </Badge>
                </li>
              ))}
              {hiddenTags > 0 ? (
                <li>
                  <Badge variant="outline" className="rounded-full px-2 py-0 text-xs">
                    +{hiddenTags}
                  </Badge>
                </li>
              ) : null}
            </ul>
          ) : null}
        </div>

        {canWrite ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="cursor-pointer text-muted-foreground"
                aria-label={`Changer l'étape de ${displayName}`}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              <DropdownMenuLabel>Changer l'étape</DropdownMenuLabel>
              {stages.map((stage) => (
                <DropdownMenuItem
                  key={stage.id}
                  disabled={stage.id === stageId}
                  className="cursor-pointer"
                  onSelect={() => onMove(contact.id, stage.id)}
                >
                  <ColorDot color={stage.color} />
                  <span className="truncate">{stage.name}</span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>
    </li>
  );
}
