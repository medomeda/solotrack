import { cn } from "@/lib/utils";
import type { TagColor } from "@/mocks/types";

import { TAG_CLASSES } from "./tag-colors";

/** Pastille d'étiquette : point + libellé, jamais la couleur seule (design system §6.3). */
export function TagPill({ color, label, className }: { color: TagColor; label: string; className?: string }) {
  const classes = TAG_CLASSES[color];
  return (
    <span
      className={cn(
        "inline-flex h-[22px] max-w-40 items-center gap-1.5 rounded-full px-2 font-medium text-xs",
        classes.pill,
        className,
      )}
    >
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", classes.dot)} />
      <span className="truncate">{label}</span>
    </span>
  );
}

export function ColorDot({ color, className }: { color: TagColor; className?: string }) {
  return (
    <span aria-hidden className={cn("inline-block size-2 shrink-0 rounded-full", TAG_CLASSES[color].dot, className)} />
  );
}
