import { cn } from "@/lib/utils";

export type Kpi = { readonly label: string; readonly value: string; readonly detail?: string };

/**
 * Bande d'indicateurs à filets (jamais des cartes ombrées) : un libellé, un chiffre en Fraunces, un détail.
 * Deux colonnes sous 1024 px ; au-delà, 4 colonnes (défaut) ou 3 (six indicateurs sur deux rangées).
 */
export function KpiStrip({ items, columns = 4 }: { items: readonly Kpi[]; columns?: 3 | 4 }) {
  if (columns === 4) {
    return (
      <dl className="grid grid-cols-2 border-y lg:grid-cols-4 lg:divide-x">
        {items.map((item, index) => (
          <div
            key={item.label}
            className={`space-y-1 py-4 lg:px-6 lg:first:pl-0 ${index % 2 === 1 ? "max-lg:pl-6" : ""} ${index > 1 ? "max-lg:border-t" : ""}`}
          >
            <KpiContent item={item} />
          </div>
        ))}
      </dl>
    );
  }
  return (
    <dl className="grid grid-cols-2 border-y lg:grid-cols-3">
      {items.map((item, index) => (
        <div
          key={item.label}
          className={cn(
            "space-y-1 py-4",
            index % 2 === 1 && "max-lg:pl-6",
            index > 1 && "max-lg:border-t",
            index % 3 === 0 ? "lg:pr-6" : "lg:border-l lg:px-6",
            index > 2 && "lg:border-t",
          )}
        >
          <KpiContent item={item} />
        </div>
      ))}
    </dl>
  );
}

function KpiContent({ item }: { item: Kpi }) {
  return (
    <>
      <dt className="text-muted-foreground text-sm">{item.label}</dt>
      <dd className="font-heading font-semibold text-3xl tabular-nums leading-9">{item.value}</dd>
      {item.detail ? <dd className="text-muted-foreground text-xs">{item.detail}</dd> : null}
    </>
  );
}
