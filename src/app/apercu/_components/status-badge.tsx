import { cn } from "@/lib/utils";

const TONES = {
  success: "bg-success-subtle text-success",
  info: "bg-info-subtle text-info",
  warning: "bg-warning-subtle text-warning",
  neutral: "bg-muted text-muted-foreground",
} as const;

const STATUS_TONE: Record<string, keyof typeof TONES> = {
  Actif: "success",
  Active: "success",
  Envoyée: "success",
  Programmé: "info",
  Programmée: "info",
  "En pause": "warning",
  Terminé: "neutral",
  Brouillon: "neutral",
  "Nouveau contact": "info",
  Publié: "success",
  Publiée: "success",
  Confirmé: "success",
  Connecté: "success",
  "À confirmer": "warning",
  Passé: "neutral",
  Annulé: "warning",
};

/** Statut en pastille : le texte porte l'information, la couleur la renforce (jamais seule). */
export function StatusBadge({ status, className }: { status: string; className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex h-[22px] items-center rounded-full px-2 font-medium text-xs",
        TONES[STATUS_TONE[status] ?? "neutral"],
        className,
      )}
    >
      {status}
    </span>
  );
}
