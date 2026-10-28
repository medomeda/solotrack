import { cn } from "@/lib/utils";

/**
 * Pastille d'une Étape ou d'une Étiquette : point + libellé sur un fond teinté (design system §6.3).
 * La couleur est une donnée saisie par l'utilisateur (hexadécimal en base), seule exception aux jetons du thème.
 * Fond et texte sont dérivés de cette couleur et des jetons `--card` et `--foreground`, donc lisibles en clair et en sombre.
 */
export function ColorPill({ color, children, className }: { color: string; children: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] max-w-40 items-center gap-1.5 rounded-full px-2 font-medium text-xs",
        className,
      )}
      style={{
        backgroundColor: `color-mix(in oklab, ${color} 16%, var(--card))`,
        color: `color-mix(in oklab, ${color} 62%, var(--foreground))`,
      }}
    >
      <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
      <span className="truncate">{children}</span>
    </span>
  );
}
