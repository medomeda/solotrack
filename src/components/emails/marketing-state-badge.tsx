import type { MarketingState } from "@/db/constants";
import { MARKETING_STATE_LABELS } from "@/lib/email-labels";
import { cn } from "@/lib/utils";

const TONES: Record<MarketingState, string> = {
  valid: "bg-success-subtle text-success",
  unknown: "bg-warning-subtle text-warning",
  unsubscribed: "bg-muted text-muted-foreground",
  unreachable: "bg-destructive/10 text-destructive",
};

/** État de consentement marketing d'un contact en pastille (texte + couleur). */
export function MarketingStateBadge({ state, className }: { state: MarketingState; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2 font-medium text-xs",
        TONES[state],
        className,
      )}
    >
      {MARKETING_STATE_LABELS[state]}
    </span>
  );
}
