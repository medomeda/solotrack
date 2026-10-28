"use client";

import { useId } from "react";

import { ChevronDown } from "lucide-react";

import { ColorDot } from "@/components/color-dot";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

import { filterButtonLabel, toggleValue } from "./contact-list-helpers";

export type FacetOption = {
  value: string;
  label: string;
  /** Teinte d'une Étape ou d'une Étiquette (donnée saisie, voir `color-dot.tsx`). */
  color?: string;
};

type FacetFilterProps = {
  label: string;
  options: FacetOption[];
  selected: string[];
  onChange: (selected: string[]) => void;
  /** Message quand la facette n'a aucune option (ex. aucune Étiquette créée). */
  emptyMessage: string;
  disabled?: boolean;
};

/** Bouton-filtre : un Popover de cases à cocher ; le libellé affiche le nombre de valeurs choisies. */
export function FacetFilter({ label, options, selected, onChange, emptyMessage, disabled = false }: FacetFilterProps) {
  const baseId = useId();
  const visibleCount = selected.length;

  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant={visibleCount > 0 ? "secondary" : "outline"}
          size="sm"
          className="cursor-pointer max-md:h-9"
          disabled={disabled}
        >
          {filterButtonLabel(label, visibleCount)}
          <ChevronDown />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-64 gap-1 p-1.5">
        <fieldset className="max-h-72 min-w-0 overflow-y-auto">
          <legend className="sr-only">Filtrer par {label.toLowerCase()}</legend>
          {options.length === 0 ? (
            <p className="px-2 py-1.5 text-muted-foreground text-sm">{emptyMessage}</p>
          ) : (
            options.map((option) => {
              const id = `${baseId}-${option.value}`;
              return (
                <label
                  key={option.value}
                  htmlFor={id}
                  className="flex min-h-9 cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-accent"
                >
                  <Checkbox
                    id={id}
                    className="cursor-pointer"
                    checked={selected.includes(option.value)}
                    onCheckedChange={() => onChange(toggleValue(selected, option.value))}
                  />
                  {option.color ? <ColorDot color={option.color} /> : null}
                  <span className="min-w-0 flex-1 truncate">{option.label}</span>
                </label>
              );
            })
          )}
        </fieldset>
        {visibleCount > 0 ? (
          <Button type="button" variant="ghost" size="sm" className="cursor-pointer" onClick={() => onChange([])}>
            Tout décocher
          </Button>
        ) : null}
      </PopoverContent>
    </Popover>
  );
}
