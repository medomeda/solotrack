import { formatNumber } from "@/lib/email-ui";

/** Consommation d'un plafond : libellé, valeur et barre (le texte porte l'information). */
export function UsageBar({ label, used, limit }: { label: string; used: number; limit: number }) {
  const percent = limit > 0 ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const isFull = limit > 0 && used >= limit;
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-3 text-sm">
        <span>{label}</span>
        <span className="text-muted-foreground tabular-nums">
          {formatNumber(used)} sur {formatNumber(limit)}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={limit}
        aria-valuenow={Math.min(used, limit)}
        className="h-2 overflow-hidden rounded-full bg-muted"
      >
        <div className={`h-full ${isFull ? "bg-warning" : "bg-primary"}`} style={{ width: `${percent}%` }} />
      </div>
    </div>
  );
}
