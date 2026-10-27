"use client";

import { useDroppable } from "@dnd-kit/react";

import { ColorDot } from "@/components/color-dot";
import { cn } from "@/lib/utils";
import type { KanbanColumn, StageOption } from "@/server/services/contact-types";

import { KanbanCard } from "./kanban-card";

type KanbanColumnViewProps = {
  column: KanbanColumn;
  stages: StageOption[];
  canWrite: boolean;
  onMove: (contactId: string, stageId: string) => void;
};

export function KanbanColumnView({ column, stages, canWrite, onMove }: KanbanColumnViewProps) {
  const { ref, isDropTarget } = useDroppable({ id: column.stage.id });

  return (
    <section
      ref={ref}
      aria-label={`Étape ${column.stage.name}`}
      className={cn(
        "flex w-72 shrink-0 snap-start flex-col rounded-lg bg-muted/60 transition-colors",
        isDropTarget && canWrite && "bg-accent ring-[1.5px] ring-primary",
      )}
    >
      <header className="flex items-center gap-2 border-b px-3 py-2">
        <ColorDot color={column.stage.color} />
        <h2 className="min-w-0 flex-1 truncate font-medium text-sm">{column.stage.name}</h2>
        <span className="text-muted-foreground text-xs tabular-nums">{column.total}</span>
      </header>

      <ul className="flex min-h-24 flex-col gap-2 p-2">
        {column.contacts.length === 0 ? (
          <li className="px-2 py-6 text-center text-muted-foreground text-xs">Aucun contact à cette étape</li>
        ) : null}
        {column.contacts.map((contact) => (
          <KanbanCard
            key={contact.id}
            contact={contact}
            stageId={column.stage.id}
            stages={stages}
            canWrite={canWrite}
            onMove={onMove}
          />
        ))}
      </ul>

      {column.total > column.contacts.length ? (
        <p className="px-3 pb-2 text-muted-foreground text-xs">
          {column.contacts.length} plus récents sur {column.total}
        </p>
      ) : null}
    </section>
  );
}
