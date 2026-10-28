"use client";

import { Check } from "lucide-react";

import { TAG_PALETTE } from "@/lib/tag-palette";
import { cn } from "@/lib/utils";

type ColorSwatchPickerProps = {
  value: string;
  onChange: (hex: string) => void;
  label: string;
  disabled?: boolean;
};

/**
 * Choix d'une teinte parmi les huit de la palette (design system §3), à la place d'un sélecteur de couleur libre.
 * Une couleur déjà enregistrée hors palette reste affichée et reste sélectionnée tant qu'on n'en choisit pas une autre.
 */
export function ColorSwatchPicker({ value, onChange, label, disabled = false }: ColorSwatchPickerProps) {
  const isCustom = !TAG_PALETTE.some((entry) => entry.hex.toLowerCase() === value.toLowerCase());
  const options = isCustom ? [{ name: "Couleur actuelle", hex: value }, ...TAG_PALETTE] : TAG_PALETTE;

  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((entry) => {
        const isSelected = entry.hex.toLowerCase() === value.toLowerCase();
        return (
          // biome-ignore lint/a11y/useSemanticElements: groupe de pastilles de couleur, le bouton radio natif ne peut pas être stylé en pastille
          <button
            key={entry.hex}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-label={entry.name}
            title={entry.name}
            disabled={disabled}
            onClick={() => onChange(entry.hex)}
            className={cn(
              "relative flex size-6 cursor-pointer items-center justify-center rounded-full outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:cursor-not-allowed disabled:opacity-50",
              isSelected && "ring-2 ring-foreground ring-offset-2 ring-offset-background",
            )}
            style={{ backgroundColor: entry.hex }}
          >
            {isSelected ? <Check className="size-3.5 text-white" strokeWidth={2.5} aria-hidden /> : null}
          </button>
        );
      })}
    </div>
  );
}
