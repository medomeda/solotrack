import { cn } from "@/lib/utils";
import type { QuizDisplayStatus } from "@/server/services/quizzes";

export const QUIZ_STATUS_LABELS: Record<QuizDisplayStatus, string> = {
  draft: "Brouillon",
  published: "Publié",
  unpublished: "Dépublié",
  archived: "Archivé",
};

const TONES: Record<QuizDisplayStatus, string> = {
  draft: "bg-muted text-muted-foreground",
  published: "bg-success-subtle text-success",
  unpublished: "bg-warning-subtle text-warning",
  archived: "bg-muted text-muted-foreground",
};

const PILL = "inline-flex h-[22px] items-center whitespace-nowrap rounded-full px-2 font-medium text-xs";

/** Statut d'un quiz en pastille : le texte porte l'information, la couleur la renforce. */
export function QuizStatusBadge({ status, className }: { status: QuizDisplayStatus; className?: string }) {
  return <span className={cn(PILL, TONES[status], className)}>{QUIZ_STATUS_LABELS[status]}</span>;
}

/** Le brouillon diffère de la version publiée : le lien public est inchangé tant qu'on ne republie pas. */
export function UnpublishedChangesBadge({ className }: { className?: string }) {
  return (
    <span className={cn(PILL, "gap-1.5 bg-info-subtle text-info", className)}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      Modifications non publiées
    </span>
  );
}
