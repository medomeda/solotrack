import type { Metadata } from "next";

import { Panel } from "@/components/panel";
import { COURSE_STATS, FORMATION_REACH } from "@/mocks/courses";

import { KpiStrip } from "../../../_components/kpi-strip";
import { StepBars } from "../../../_components/step-bars";
import { FormationShell } from "../_components/formation-shell";

export const metadata: Metadata = { title: "Formation : statistiques" };

const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export default function Page() {
  return (
    <FormationShell>
      <KpiStrip
        items={[
          {
            label: "Élèves actifs",
            value: String(COURSE_STATS.activeLearners),
            detail: "ont ouvert une leçon ce mois-ci",
          },
          { label: "Progression moyenne", value: "58 %", detail: "sur l'ensemble des 34 leçons" },
          { label: "Formation terminée", value: "21 %", detail: "des élèves ont fini le module 6" },
          { label: "Chiffre d'affaires", value: euro.format(31360), detail: "sur 90 jours" },
        ]}
      />
      <Panel
        title="Où l'on perd du monde"
        description="Élèves ayant ouvert au moins une leçon de chaque module. Le pourcentage compare au module précédent."
      >
        <StepBars steps={FORMATION_REACH} color="menthe" />
      </Panel>
    </FormationShell>
  );
}
