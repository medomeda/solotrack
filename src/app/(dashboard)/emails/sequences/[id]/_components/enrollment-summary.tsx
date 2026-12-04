import type { EmailEnrollmentExitReason } from "@/db/constants";
import { ENROLLMENT_EXIT_REASON_LABELS } from "@/lib/email-labels";
import { formatNumber } from "@/lib/email-ui";
import type { EnrollmentCounts } from "@/server/services/email-stats";

const EXIT_ORDER: readonly EmailEnrollmentExitReason[] = [
  "unsubscribed",
  "unreachable",
  "unknown_consent",
  "invalid_email",
];

/** Décomptes d'inscriptions par statut, et motifs de sortie (désinscription, adresse injoignable…). */
export function EnrollmentSummary({ counts }: { counts: EnrollmentCounts }) {
  const items = [
    { label: "En cours", value: counts.active },
    { label: "Terminées", value: counts.completed },
    { label: "Sorties", value: counts.exited },
  ];
  const exits = EXIT_ORDER.filter((reason) => counts.exitedByReason[reason] > 0);

  return (
    <div className="space-y-3" data-testid="sequence-enrollments">
      <p className="text-sm">
        <strong className="font-semibold tabular-nums">{formatNumber(counts.total)}</strong>{" "}
        {counts.total > 1 ? "contacts inscrits" : "contact inscrit"} depuis la première activation
      </p>
      <dl className="grid grid-cols-3 border-y">
        {items.map((item, index) => (
          <div key={item.label} className={index > 0 ? "border-l py-3 pl-4" : "py-3 pr-4"}>
            <dt className="text-muted-foreground text-xs">{item.label}</dt>
            <dd className="font-heading font-semibold text-2xl tabular-nums leading-8">{formatNumber(item.value)}</dd>
          </div>
        ))}
      </dl>
      {exits.length > 0 ? (
        <div className="space-y-1.5">
          <p className="text-muted-foreground text-xs">Motifs de sortie</p>
          <ul className="space-y-1 text-sm">
            {exits.map((reason) => {
              const label = ENROLLMENT_EXIT_REASON_LABELS[reason];
              return (
                <li key={reason} className="flex items-center justify-between gap-3">
                  <span>{label.charAt(0).toUpperCase() + label.slice(1)}</span>
                  <span className="tabular-nums">{formatNumber(counts.exitedByReason[reason])}</span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
      <p className="text-muted-foreground text-xs">
        Un contact n'entre qu'une fois. Il sort de la Séquence s'il se désinscrit, si son adresse devient injoignable ou
        si son consentement n'est plus valide au moment d'un envoi.
      </p>
    </div>
  );
}
