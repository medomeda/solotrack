import { SUCCESS_INDICATORS } from "@/mocks/dashboard";

/** Les quatre indicateurs de succès du PRD §10, en une bande à filets (pas quatre cartes ombrées). */
export function SuccessStrip() {
  return (
    <dl className="grid grid-cols-1 divide-y border-y sm:grid-cols-2 sm:divide-x sm:divide-y-0 lg:grid-cols-4">
      {SUCCESS_INDICATORS.map((indicator, index) => (
        <div
          key={indicator.id}
          className={`flex flex-col gap-1 py-4 sm:px-6 sm:first:pl-0 ${index === 2 ? "sm:border-t-0 max-lg:border-t" : ""} ${index === 1 ? "max-sm:border-t-0" : ""}`}
        >
          <dt className="text-muted-foreground text-sm">{indicator.label}</dt>
          <dd className="font-heading font-semibold text-3xl tabular-nums leading-9">{indicator.value}</dd>
          <dd className="text-sm">{indicator.detail}</dd>
          {indicator.progress === null ? null : (
            <dd
              className="mt-1 h-1 w-full overflow-hidden rounded-full bg-muted"
              role="progressbar"
              aria-valuenow={indicator.progress}
              aria-valuemin={0}
              aria-valuemax={100}
              aria-label={indicator.label}
            >
              <span className="block h-full rounded-full bg-primary" style={{ width: `${indicator.progress}%` }} />
            </dd>
          )}
          <dd className="text-muted-foreground text-xs">{indicator.from}</dd>
        </div>
      ))}
    </dl>
  );
}
