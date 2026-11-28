import type { ReactNode } from "react";

import { Label } from "@/components/ui/label";

/** Ligne « libellé + valeur » de la fiche. Si `htmlFor` est fourni, le libellé est relié au contrôle. */
export function FieldRow({ label, htmlFor, children }: { label: string; htmlFor?: string; children: ReactNode }) {
  return (
    <div className="grid grid-cols-[6.5rem_minmax(0,1fr)] items-start gap-3">
      {htmlFor ? (
        <Label htmlFor={htmlFor} className="text-muted-foreground h-8">
          {label}
        </Label>
      ) : (
        <span className="flex items-center font-medium text-muted-foreground text-sm h-8">{label}</span>
      )}
      <div className="min-w-0">{children}</div>
    </div>
  );
}
