export type Kpi = { readonly label: string; readonly value: string; readonly detail?: string };

/** Bande d'indicateurs à filets (jamais des cartes ombrées) : un libellé, un chiffre en Fraunces, un détail. */
export function KpiStrip({ items }: { items: readonly Kpi[] }) {
  return (
    <dl className="grid grid-cols-2 border-y lg:grid-cols-4 lg:divide-x">
      {items.map((item, index) => (
        <div
          key={item.label}
          className={`space-y-1 py-4 lg:px-6 lg:first:pl-0 ${index % 2 === 1 ? "max-lg:pl-6" : ""} ${index > 1 ? "max-lg:border-t" : ""}`}
        >
          <dt className="text-muted-foreground text-sm">{item.label}</dt>
          <dd className="font-heading font-semibold text-3xl tabular-nums leading-9">{item.value}</dd>
          {item.detail ? <dd className="text-muted-foreground text-xs">{item.detail}</dd> : null}
        </div>
      ))}
    </dl>
  );
}
