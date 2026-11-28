import { Skeleton } from "@/components/ui/skeleton";

const FIELD_KEYS = ["a", "b", "c", "d", "e"];
const ACTIVITY_KEYS = ["a", "b", "c", "d"];

/** Même squelette que la fiche : en-tête, fil d'activité à gauche, informations à droite. */
export default function Loading() {
  return (
    <div className="space-y-6" aria-busy="true">
      <p role="status" className="sr-only">
        Chargement de la fiche contact…
      </p>
      <Skeleton className="h-4 w-36" />
      <div className="flex items-start gap-4 sm:gap-5">
        <Skeleton className="size-14 shrink-0 rounded-full sm:size-16" />
        <div className="w-full max-w-md space-y-3">
          <Skeleton className="h-9 w-64 max-w-full" />
          <Skeleton className="h-5 w-48" />
          <Skeleton className="h-4 w-full" />
        </div>
      </div>
      <div className="grid gap-10 border-t pt-8 lg:grid-cols-[minmax(0,1fr)_21rem] xl:grid-cols-[minmax(0,1fr)_23rem] xl:gap-14">
        <div className="space-y-5">
          <Skeleton className="h-5 w-24" />
          <Skeleton className="h-24 w-full rounded-lg" />
          {ACTIVITY_KEYS.map((key) => (
            <div key={key} className="flex gap-3">
              <Skeleton className="size-7 shrink-0 rounded-md" />
              <Skeleton className="h-10 w-full" />
            </div>
          ))}
        </div>
        <div className="space-y-4">
          <Skeleton className="h-5 w-28" />
          {FIELD_KEYS.map((key) => (
            <Skeleton key={key} className="h-8 w-full" />
          ))}
        </div>
      </div>
    </div>
  );
}
