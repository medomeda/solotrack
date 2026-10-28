import { cn } from "@/lib/utils";
import { dayNumber, type MockPost, NETWORK_COLORS } from "@/mocks/social";

import { TAG_CLASSES } from "./tag-colors";

const WEEKDAYS = ["Lun.", "Mar.", "Mer.", "Jeu.", "Ven.", "Sam.", "Dim."];
const WEEKS = 4;

/** Calendrier éditorial : quatre semaines à partir de lundi, chaque publication est une ligne teintée par réseau. */
export function MonthCalendar({ posts, todayOffset }: { posts: readonly MockPost[]; todayOffset: number }) {
  return (
    <div className="overflow-x-auto">
      <div className="min-w-[48rem]">
        <div className="grid grid-cols-7 border-b">
          {WEEKDAYS.map((day) => (
            <p key={day} className="py-2 text-center text-muted-foreground text-xs">
              {day}
            </p>
          ))}
        </div>
        <div className="grid grid-cols-7 border-l">
          {Array.from({ length: WEEKS * 7 }, (_, offset) => {
            const dayPosts = posts.filter((post) => post.offset === offset);
            const isToday = offset === todayOffset;
            return (
              <div
                key={offset}
                className={cn("min-h-28 space-y-1 border-r border-b p-1.5", offset < todayOffset && "bg-muted/40")}
              >
                <p
                  className={cn(
                    "flex size-6 items-center justify-center rounded-full text-xs tabular-nums",
                    isToday ? "bg-primary font-semibold text-primary-foreground" : "text-muted-foreground",
                  )}
                >
                  {dayNumber(offset)}
                </p>
                {dayPosts.map((post) => (
                  <p
                    key={post.title}
                    className={cn(
                      "overflow-hidden rounded px-1.5 py-1 text-xs leading-4",
                      TAG_CLASSES[NETWORK_COLORS[post.network]].pill,
                      post.status === "Brouillon" && "border border-current border-dashed",
                      post.status === "Publié" && "opacity-70",
                    )}
                  >
                    <span className="block font-medium">
                      {post.time} · {post.network}
                    </span>
                    <span className="block">{post.title}</span>
                  </p>
                ))}
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
