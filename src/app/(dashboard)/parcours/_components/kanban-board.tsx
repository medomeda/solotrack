"use client";

import { useEffect, useState } from "react";

import { useRouter } from "next/navigation";

import { DragDropProvider, type DragEndEvent } from "@dnd-kit/react";
import { toast } from "sonner";

import { changeContactStageAction } from "@/server/actions/contacts";
import type { KanbanColumn } from "@/server/services/contact-types";

import { KanbanColumnView } from "./kanban-column";

/** Déplace une carte dans l'état local (mise à jour optimiste), en ajustant les totaux des colonnes. */
function moveContact(columns: KanbanColumn[], contactId: string, toStageId: string): KanbanColumn[] {
  const from = columns.find((column) => column.contacts.some((contact) => contact.id === contactId));
  const contact = from?.contacts.find((item) => item.id === contactId);
  if (!from || !contact || from.stage.id === toStageId) return columns;

  return columns.map((column) => {
    if (column.stage.id === from.stage.id) {
      return {
        ...column,
        contacts: column.contacts.filter((item) => item.id !== contactId),
        total: Math.max(0, column.total - 1),
      };
    }
    if (column.stage.id === toStageId) {
      return { ...column, contacts: [contact, ...column.contacts], total: column.total + 1 };
    }
    return column;
  });
}

export function KanbanBoard({ columns, canWrite }: { columns: KanbanColumn[]; canWrite: boolean }) {
  const router = useRouter();
  const [localColumns, setLocalColumns] = useState(columns);
  // Après router.refresh(), la vérité serveur remplace l'état optimiste
  useEffect(() => setLocalColumns(columns), [columns]);

  const stages = columns.map((column) => column.stage);

  async function move(contactId: string, toStageId: string) {
    const previous = localColumns;
    const next = moveContact(previous, contactId, toStageId);
    if (next === previous) return;

    setLocalColumns(next);
    const result = await changeContactStageAction({ id: contactId, pipelineStageId: toStageId });
    if (!result.success) {
      setLocalColumns(previous);
      toast.error(result.error);
      return;
    }
    toast.success(`Déplacé vers ${result.data.stageName}`);
    router.refresh();
  }

  function handleDragEnd(event: DragEndEvent) {
    if (event.canceled) return;
    const sourceId = event.operation.source?.id;
    const targetId = event.operation.target?.id;
    if (sourceId === undefined || targetId === undefined) return;
    void move(String(sourceId), String(targetId));
  }

  return (
    <DragDropProvider onDragEnd={handleDragEnd}>
      <div className="flex snap-x gap-3 overflow-x-auto pb-4">
        {localColumns.map((column) => (
          <KanbanColumnView
            key={column.stage.id}
            column={column}
            stages={stages}
            canWrite={canWrite}
            onMove={(contactId, stageId) => void move(contactId, stageId)}
          />
        ))}
      </div>
    </DragDropProvider>
  );
}
