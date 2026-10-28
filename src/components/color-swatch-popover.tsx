"use client";

import { ColorSwatchPicker } from "@/components/color-swatch-picker";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

type ColorSwatchPopoverProps = {
  value: string;
  onChange: (hex: string) => void;
  label: string;
  disabled?: boolean;
};

/** Une seule pastille dans la ligne ; la palette de huit teintes s'ouvre au clic. */
export function ColorSwatchPopover({ value, onChange, label, disabled = false }: ColorSwatchPopoverProps) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`${label} : changer`}
          title={label}
          disabled={disabled}
          className="size-6 shrink-0 cursor-pointer rounded-full outline-none ring-offset-2 ring-offset-background focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          style={{ backgroundColor: value }}
        />
      </PopoverTrigger>
      <PopoverContent align="start" className="w-auto p-3">
        <ColorSwatchPicker label={label} value={value} onChange={onChange} />
      </PopoverContent>
    </Popover>
  );
}
