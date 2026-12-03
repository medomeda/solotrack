"use client";

import { Monitor, Smartphone } from "lucide-react";

import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

export type PreviewDevice = "desktop" | "mobile";

const ITEM_CLASS =
  "h-11 cursor-pointer gap-1.5 px-3 text-xs data-[state=on]:bg-card data-[state=on]:ring-1 data-[state=on]:ring-border sm:h-7 sm:px-2.5";

/** Bascule « Ordinateur » / « Mobile » d'un aperçu d'e-mail (éditeur de Campagne, aperçu d'un Modèle). */
export function PreviewDeviceToggle({
  value,
  onValueChange,
}: {
  value: PreviewDevice;
  onValueChange: (value: PreviewDevice) => void;
}) {
  return (
    <div className="inline-flex items-center rounded-md bg-muted p-0.5">
      <ToggleGroup
        type="single"
        spacing={0}
        value={value}
        onValueChange={(next) => (next ? onValueChange(next as PreviewDevice) : undefined)}
        aria-label="Format de l'aperçu"
        className="gap-0.5"
      >
        <ToggleGroupItem value="desktop" aria-label="Ordinateur" className={ITEM_CLASS}>
          <Monitor className="size-3.5" strokeWidth={1.75} aria-hidden />
          Ordinateur
        </ToggleGroupItem>
        <ToggleGroupItem value="mobile" aria-label="Mobile" className={ITEM_CLASS}>
          <Smartphone className="size-3.5" strokeWidth={1.75} aria-hidden />
          Mobile
        </ToggleGroupItem>
      </ToggleGroup>
    </div>
  );
}
