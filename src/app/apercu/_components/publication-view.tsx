import { Panel } from "@/components/panel";
import { cn } from "@/lib/utils";

import { MockButton } from "./mock-button";
import { StatusBadge } from "./status-badge";

type PublicationViewProps = {
  status: string;
  note: string;
  url: string;
  embed: string;
  checks: readonly { readonly label: string; readonly ok: boolean }[];
};

/** Dernière étape de tout constructeur : vérifier, puis diffuser (lien ou intégration) et publier. */
export function PublicationView({ status, note, url, embed, checks }: PublicationViewProps) {
  const todo = checks.filter((check) => !check.ok).length;
  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Panel
        title="Avant de publier"
        description={
          todo === 0
            ? "Tout est en ordre"
            : `${todo} point${todo > 1 ? "s" : ""} à corriger, sans bloquer la publication`
        }
      >
        <ul className="space-y-2.5 text-sm">
          {checks.map((check) => (
            <li key={check.label} className="flex items-start gap-2">
              <span
                aria-hidden
                className={cn(
                  "mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-full font-semibold text-[10px]",
                  check.ok ? "bg-success-subtle text-success" : "bg-warning-subtle text-warning",
                )}
              >
                {check.ok ? "✓" : "!"}
              </span>
              <span>
                <span className="sr-only">{check.ok ? "Fait : " : "À corriger : "}</span>
                {check.label}
              </span>
            </li>
          ))}
        </ul>
      </Panel>

      <div className="space-y-10">
        <Panel title="Publication" description={note}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <StatusBadge status={status} />
            <div className="flex flex-wrap gap-2">
              {status === "Brouillon" ? (
                <MockButton message="Aperçu : mettra la page de vente en ligne.">Publier</MockButton>
              ) : (
                <>
                  <MockButton
                    variant="outline"
                    message="Aperçu : retirera la page publique, les données déjà captées restent."
                  >
                    Dépublier
                  </MockButton>
                  <MockButton message="Aperçu : mettra la version actuelle en ligne.">
                    Mettre à jour la publication
                  </MockButton>
                </>
              )}
            </div>
          </div>
        </Panel>
        <Panel title="Lien de partage" description="À utiliser dans un e-mail, une publication ou un bouton">
          <p className="flex items-center justify-between gap-3 rounded-md border bg-card px-3 py-2 text-sm">
            <span className="min-w-0 break-all">{url}</span>
            <MockButton variant="ghost" size="sm" message="Aperçu : copiera le lien.">
              Copier
            </MockButton>
          </p>
        </Panel>
        <Panel title="Intégration" description="À coller dans une page de votre site">
          <pre className="overflow-x-auto rounded-md border bg-muted p-3 font-mono text-xs leading-5">{embed}</pre>
        </Panel>
      </div>
    </div>
  );
}
