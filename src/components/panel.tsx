import type { ReactNode } from "react";

/** Bloc de contenu sans carte ni ombre : un titre, un filet, la donnée (design system §10). */
export function Panel({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="space-y-4">
      <div className="flex items-start justify-between gap-4 border-b pb-3">
        <div className="min-w-0">
          <h3 className="font-semibold text-base leading-6">{title}</h3>
          {description ? <p className="text-muted-foreground text-sm">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
