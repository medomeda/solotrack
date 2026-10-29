import { Skeleton } from "@/components/ui/skeleton";

const ROW_KEYS = ["a", "b", "c"];

export default function Loading() {
  return (
    <div className="max-w-4xl space-y-6" aria-busy="true">
      <p role="status" className="sr-only">
        Chargement des Segments…
      </p>
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <div className="divide-y rounded-lg border">
        {ROW_KEYS.map((key) => (
          <div key={key} className="space-y-2 p-3">
            <Skeleton className="h-8 w-72 max-w-full" />
            <Skeleton className="h-5 w-96 max-w-full" />
          </div>
        ))}
      </div>
    </div>
  );
}
