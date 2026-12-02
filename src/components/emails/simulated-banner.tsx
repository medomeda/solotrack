import { FlaskConical } from "lucide-react";

/** Bandeau du mode simulé : aucun e-mail réel ne part, les messages sont conservés et consultables. */
export function SimulatedBanner() {
  return (
    <p role="status" className="flex items-start gap-2 rounded-md bg-info-subtle px-4 py-3 text-info text-sm">
      <FlaskConical className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
      <span>
        <strong className="font-medium">Mode simulé : aucun e-mail réel n'est envoyé.</strong> Les messages sont
        préparés et conservés pour être consultés, comme s'ils étaient partis.
      </span>
    </p>
  );
}
