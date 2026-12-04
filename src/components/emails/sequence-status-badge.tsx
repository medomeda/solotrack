import type { EmailSequencePauseReason, EmailSequenceStatus } from "@/db/constants";
import { SEQUENCE_PAUSE_REASON_LABELS, SEQUENCE_STATUS_LABELS } from "@/lib/email-labels";
import { cn } from "@/lib/utils";

/**
 * Statut d'une Séquence en pastille (liste et parcours) : « Brouillon », « Active », « En pause » ou, en alerte,
 * « En pause : déclencheur supprimé ». Le texte porte l'information, la couleur la renforce.
 */
export function SequenceStatusBadge({
  status,
  pausedReason,
  className,
}: {
  status: EmailSequenceStatus;
  pausedReason: EmailSequencePauseReason | null;
  className?: string;
}) {
  const isTriggerDeleted = status === "paused" && pausedReason === "trigger_deleted";
  const label =
    status === "paused" && pausedReason ? SEQUENCE_PAUSE_REASON_LABELS[pausedReason] : SEQUENCE_STATUS_LABELS[status];
  const tone = isTriggerDeleted
    ? "bg-warning-subtle text-warning"
    : status === "active"
      ? "bg-success-subtle text-success"
      : status === "paused"
        ? "bg-info-subtle text-info"
        : "bg-muted text-muted-foreground";
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2 font-medium text-xs",
        tone,
        className,
      )}
    >
      {label}
    </span>
  );
}
