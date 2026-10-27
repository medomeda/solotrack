import { Check, Circle, Clock } from "lucide-react";

import { REPLACED_TOOLS } from "@/mocks/dashboard";

const STATE_ICON = { Fait: Check, "En cours": Clock, Prévu: Circle } as const;

/** Réponse au premier objectif du PRD : remplacer la pile d'outils déconnectés. */
export function ReplacedTools() {
  return (
    <ul className="divide-y">
      {REPLACED_TOOLS.map((row) => {
        const Icon = STATE_ICON[row.state];
        return (
          <li key={row.tool} className="flex items-center gap-3 py-2.5 first:pt-0 text-sm">
            <Icon
              className={`size-4 shrink-0 ${row.state === "Fait" ? "text-success" : "text-muted-foreground"}`}
              strokeWidth={1.75}
              aria-hidden
            />
            <div className="min-w-0 flex-1">
              <p className="font-medium">{row.tool}</p>
              <p className="text-muted-foreground">{row.module}</p>
            </div>
            <p className="shrink-0 text-right text-xs">
              <span className="block font-medium">{row.state}</span>
              <span className="text-muted-foreground">Phase {row.phase}</span>
            </p>
          </li>
        );
      })}
    </ul>
  );
}
