import { type CampaignDisplayStatus, DISPLAY_STATUS_LABELS } from "@/lib/email-ui";
import { cn } from "@/lib/utils";

const TONES: Record<CampaignDisplayStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  sending: "bg-info-subtle text-info",
  sent: "bg-success-subtle text-success",
  sent_with_failures: "bg-warning-subtle text-warning",
  cancelled: "bg-muted text-muted-foreground",
};

/** Statut d'une Campagne en pastille : le texte porte l'information, la couleur la renforce. */
export function CampaignStatusBadge({ status, className }: { status: CampaignDisplayStatus; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2 font-medium text-xs",
        TONES[status],
        className,
      )}
    >
      {DISPLAY_STATUS_LABELS[status]}
    </span>
  );
}
