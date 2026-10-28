import type { Metadata } from "next";

import { Panel } from "@/components/panel";
import { FORMATION_PRICING } from "@/mocks/courses";

import { BuilderFooter } from "../../../_components/builder-footer";
import { FormationShell } from "../_components/formation-shell";

export const metadata: Metadata = { title: "Formation : prix et accès" };

export default function Page() {
  return (
    <FormationShell>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Prix et accès" description="Ce que paie l'élève, et ce que cela lui ouvre">
          <dl className="divide-y text-sm">
            {FORMATION_PRICING.rows.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd className="text-right font-medium">{row.value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title="À l'achat" description="Le contrat commun : l'élève est un contact comme les autres">
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            {FORMATION_PRICING.effects.map((effect) => (
              <li key={effect}>{effect}</li>
            ))}
          </ol>
        </Panel>
      </div>
      <BuilderFooter
        previous={{ href: "/apercu/formations/constructeur", label: "Plan et leçons" }}
        next={{ href: "/apercu/formations/constructeur/publication", label: "Publication" }}
      />
    </FormationShell>
  );
}
