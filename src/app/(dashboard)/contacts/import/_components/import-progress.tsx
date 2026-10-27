import { Progress } from "@/components/ui/progress";
import { Spinner } from "@/components/ui/spinner";

type ImportProgressProps = { completedBatches: number; totalBatches: number; created: number; duplicates: number };

/** Progression de l'import : lots terminés sur total, annoncée aux lecteurs d'écran. */
export function ImportProgress({ completedBatches, totalBatches, created, duplicates }: ImportProgressProps) {
  const percent = totalBatches === 0 ? 0 : Math.round((completedBatches / totalBatches) * 100);
  return (
    <div className="space-y-4" aria-busy="true">
      <div className="flex items-center gap-2">
        <Spinner />
        <p className="font-medium">Import en cours…</p>
      </div>
      <Progress value={percent} aria-label="Progression de l'import" className="h-2" />
      <p role="status" aria-live="polite" className="text-sm">
        {completedBatches} lot{completedBatches > 1 ? "s" : ""} terminé{completedBatches > 1 ? "s" : ""} sur{" "}
        {totalBatches} ({percent} %) — {created} créé{created > 1 ? "s" : ""}, {duplicates} doublon
        {duplicates > 1 ? "s" : ""} ignoré{duplicates > 1 ? "s" : ""} jusqu'ici.
      </p>
      <p className="text-muted-foreground text-sm">
        Ne fermez pas cette page tant que l'import n'est pas terminé. Les lots déjà traités sont conservés en cas
        d'interruption.
      </p>
    </div>
  );
}
