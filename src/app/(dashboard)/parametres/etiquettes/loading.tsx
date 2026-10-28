import { Skeleton } from "@/components/ui/skeleton";

const ROW_KEYS = ["a", "b", "c", "d"];

export default function Loading() {
  return (
    <div className="max-w-3xl space-y-6" aria-busy="true">
      <p role="status" className="sr-only">
        Chargement des étiquettes…
      </p>
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-96 max-w-full" />
      </div>
      <Skeleton className="h-20 w-full rounded-lg" />
      <div className="divide-y rounded-lg border">
        {ROW_KEYS.map((key) => (
          <div key={key} className="flex h-14 items-center gap-3 px-3">
            <Skeleton className="size-6 rounded-full" />
            <Skeleton className="h-8 flex-1" />
            <Skeleton className="h-5 w-20" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    </div>
  );
}
