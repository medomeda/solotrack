"use client";

import { useState } from "react";

import Link from "next/link";

import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { SegmentSummary } from "@/server/schemas/segments";

type SegmentsPickerProps = {
  segments: SegmentSummary[];
  onApply: (segment: SegmentSummary) => void;
  disabled?: boolean;
};

/** Sélecteur « Segments » : applique en un clic les filtres d'un Segment enregistré (tous les rôles). */
export function SegmentsPicker({ segments, onApply, disabled = false }: SegmentsPickerProps) {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="cursor-pointer max-md:h-9" disabled={disabled}>
          Segments
          <ChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 gap-1 p-1.5">
        {segments.length === 0 ? (
          <p className="px-2 py-1.5 text-muted-foreground text-sm">
            Aucun Segment enregistré. Filtrez la liste puis enregistrez le filtre comme Segment.
          </p>
        ) : (
          <ul aria-label="Segments enregistrés" className="max-h-72 overflow-y-auto">
            {segments.map((segment) => (
              <li key={segment.id}>
                <button
                  type="button"
                  className="flex w-full cursor-pointer items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={() => {
                    setIsOpen(false);
                    onApply(segment);
                  }}
                >
                  <span className="truncate">{segment.name}</span>
                  {segment.ignoredCount > 0 ? (
                    <span className="shrink-0 text-muted-foreground text-xs">
                      {segment.ignoredCount} {segment.ignoredCount > 1 ? "critères ignorés" : "critère ignoré"}
                    </span>
                  ) : null}
                </button>
              </li>
            ))}
          </ul>
        )}
        <Link
          href="/segments"
          className="cursor-pointer rounded-md px-2 py-1.5 text-primary text-sm outline-none hover:bg-accent focus-visible:ring-2 focus-visible:ring-ring"
        >
          Gérer les Segments
        </Link>
      </PopoverContent>
    </Popover>
  );
}
