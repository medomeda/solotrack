import { Skeleton } from "@/components/ui/skeleton";

const KPI_KEYS = ["a", "b", "c", "d"];
const ROW_KEYS = ["a", "b", "c", "d", "e"];

export default function Loading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <p role="status" className="sr-only">
        Chargement de l'attribution…
      </p>
      <div className="space-y-2">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-4 w-72 max-w-full" />
      </div>
      <Skeleton className="h-9 w-72 max-w-full" />
      <div className="grid grid-cols-2 gap-6 border-y py-4 lg:grid-cols-4">
        {KPI_KEYS.map((key) => (
          <div key={key} className="space-y-2">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-8 w-16" />
          </div>
        ))}
      </div>
      <div className="space-y-3">
        <Skeleton className="h-5 w-48" />
        {ROW_KEYS.map((key) => (
          <Skeleton key={key} className="h-10 w-full" />
        ))}
      </div>
    </div>
  );
}
