import {
  ArrowRightLeft,
  CalendarDays,
  ClipboardCheck,
  type LucideIcon,
  Mail,
  ShoppingBag,
  StickyNote,
} from "lucide-react";

import { RECENT_ACTIVITY } from "@/mocks/dashboard";

const ICONS: Record<(typeof RECENT_ACTIVITY)[number]["kind"], LucideIcon> = {
  stage: ArrowRightLeft,
  quiz: ClipboardCheck,
  appointment: CalendarDays,
  note: StickyNote,
  email: Mail,
  purchase: ShoppingBag,
};

/** Fil d'Activité global : même vocabulaire que la fiche contact (icône nue, texte, temps relatif). */
export function ActivityFeed() {
  return (
    <ul className="space-y-3">
      {RECENT_ACTIVITY.map((entry) => {
        const Icon = ICONS[entry.kind];
        return (
          <li key={entry.text} className="flex items-start gap-3 text-sm">
            <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
            <p className="min-w-0 flex-1">{entry.text}</p>
            <time className="shrink-0 text-muted-foreground text-xs">{entry.time}</time>
          </li>
        );
      })}
    </ul>
  );
}
