"use client";

import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import type { SegmentSummary } from "@/server/schemas/segments";

import { SegmentRow } from "./segment-row";
import type { SegmentCatalog } from "./segment-summary";

type SegmentsManagerProps = {
  segments: SegmentSummary[];
  catalog: SegmentCatalog;
  canConfigure: boolean;
};

/** Liste des Segments : lecture pour tous, renommage et suppression pour l'administrateur. */
export function SegmentsManager({ segments, catalog, canConfigure }: SegmentsManagerProps) {
  return (
    <div className="space-y-4">
      {canConfigure ? null : (
        <p className="text-muted-foreground text-sm">
          Lecture seule : seul un administrateur peut modifier les Segments.
        </p>
      )}
      {segments.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyTitle>Aucun Segment pour le moment</EmptyTitle>
            <EmptyDescription>
              {canConfigure
                ? "Filtrez la liste des contacts puis « Enregistrez le filtre comme Segment » : il apparaîtra ici avec son effectif."
                : "Un administrateur peut en créer en filtrant la liste des contacts, puis en enregistrant le filtre comme Segment."}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <ul aria-label="Segments enregistrés" className="divide-y rounded-lg border">
          {segments.map((segment) => (
            <SegmentRow key={segment.id} segment={segment} catalog={catalog} canConfigure={canConfigure} />
          ))}
        </ul>
      )}
    </div>
  );
}
