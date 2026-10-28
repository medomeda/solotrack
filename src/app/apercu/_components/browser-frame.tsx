import type { ReactNode } from "react";

/** Cadre de navigateur : montre une page publique (réservation, espace apprenant) telle que la verra le visiteur. */
export function BrowserFrame({ url, children }: { url: string; children: ReactNode }) {
  return (
    <div className="overflow-hidden rounded-lg border bg-card">
      <div className="flex items-center gap-3 border-b bg-muted/60 px-3 py-2">
        <span aria-hidden className="flex gap-1.5">
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
        </span>
        <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap rounded-md bg-background px-3 py-1 text-muted-foreground text-xs">
          {url}
        </span>
      </div>
      <div className="p-5 sm:p-8">{children}</div>
    </div>
  );
}
