import type { BrandColor } from "@/db/constants";
import { BRAND_COLOR_CLASSES } from "@/lib/brand-colors";
import { cn } from "@/lib/utils";

export type BrandPreview = { displayName: string; color: BrandColor; logoUrl: string | null };

/**
 * En-tête de la page publique aux couleurs du profil de marque : logo (ou initiale) et nom affiché, sur un bandeau teinté.
 * Sert aux aperçus du dashboard (profil de marque, constructeur de quiz).
 */
export function BrandHeader({ brand, className }: { brand: BrandPreview; className?: string }) {
  const classes = BRAND_COLOR_CLASSES[brand.color];
  const name = brand.displayName.trim() || "Votre marque";
  return (
    <div className={cn("flex items-center gap-3 px-4 py-3", classes.soft, className)}>
      {brand.logoUrl ? (
        // biome-ignore lint/performance/noImgElement: logo servi par notre route (taille bornée), sans optimisation Next
        <img src={brand.logoUrl} alt={`Logo ${name}`} className="size-8 shrink-0 rounded-md bg-card object-contain" />
      ) : (
        <span
          aria-hidden
          className={cn(
            "flex size-8 shrink-0 items-center justify-center rounded-md font-heading font-semibold text-sm",
            classes.solid,
          )}
        >
          {name.charAt(0).toUpperCase()}
        </span>
      )}
      <span className="min-w-0 truncate font-medium text-sm">{name}</span>
    </div>
  );
}
