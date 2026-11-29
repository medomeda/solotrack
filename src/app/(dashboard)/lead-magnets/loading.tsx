import { Skeleton } from "@/components/ui/skeleton";

const ROW_KEYS = ["a", "b", "c", "d"];

export default function Loading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <p role="status" className="sr-only">
        Chargement des lead magnets…
      </p>
      <div className="flex items-end justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-9 w-48" />
          <Skeleton className="h-4 w-96 max-w-full" />
        </div>
        <Skeleton className="h-8 w-24" />
      </div>
      <Skeleton className="h-10 w-full max-w-md" />
      <div className="divide-y rounded-lg border">
        {ROW_KEYS.map((key) => (
          <div key={key} className="flex h-16 items-center gap-4 px-4">
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-5 w-20 rounded-full" />
            <Skeleton className="hidden h-4 w-12 md:block" />
            <Skeleton className="hidden h-4 w-20 md:block" />
            <Skeleton className="size-7" />
          </div>
        ))}
      </div>
    </div>
  );
}
