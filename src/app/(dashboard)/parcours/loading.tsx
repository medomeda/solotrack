import { Skeleton } from "@/components/ui/skeleton";

const SKELETON_COLUMNS = ["col-1", "col-2", "col-3", "col-4", "col-5"];
const SKELETON_CARDS = ["card-1", "card-2", "card-3"];

export default function Loading() {
  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-40" />
      </div>
      <div className="flex gap-3 overflow-hidden">
        {SKELETON_COLUMNS.map((column) => (
          <div key={column} className="w-72 shrink-0 space-y-2 rounded-lg bg-muted/60 p-2">
            <Skeleton className="h-8 w-full" />
            {SKELETON_CARDS.map((card) => (
              <Skeleton key={card} className="h-24 w-full" />
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
