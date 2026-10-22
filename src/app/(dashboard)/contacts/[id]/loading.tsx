import { Skeleton } from "@/components/ui/skeleton";

const FIELD_KEYS = ["a", "b", "c", "d", "e", "f", "g"];

export default function Loading() {
  return (
    <div className="space-y-4" aria-busy="true">
      <p role="status" className="sr-only">
        Chargement de la fiche contact…
      </p>
      <div className="space-y-2">
        <Skeleton className="h-4 w-36" />
        <Skeleton className="h-8 w-64" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="space-y-6">
          <div className="space-y-3 rounded-lg border p-4">
            <Skeleton className="h-5 w-28" />
            {FIELD_KEYS.map((key) => (
              <Skeleton key={key} className="h-8 w-full" />
            ))}
          </div>
          <div className="space-y-3 rounded-lg border p-4">
            <Skeleton className="h-5 w-16" />
            <Skeleton className="h-32 w-full" />
          </div>
        </div>
        <Skeleton className="h-48 w-full" />
      </div>
    </div>
  );
}
