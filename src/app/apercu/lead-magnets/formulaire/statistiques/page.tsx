import type { Metadata } from "next";

import { Panel } from "@/components/panel";
import { FORM_STATS } from "@/mocks/lead-magnets";

import { BarList } from "../../../_components/bar-list";
import { KpiStrip } from "../../../_components/kpi-strip";
import { LineChart } from "../../../_components/line-chart";
import { FormShell } from "../_components/form-shell";

export const metadata: Metadata = { title: "Formulaire d'opt-in : statistiques" };

const numberFormat = new Intl.NumberFormat("fr-FR");
const WEEKS = ["1 sept.", "8", "15", "22", "29", "6 oct.", "13", "20 oct."];

export default function Page() {
  const rate = ((FORM_STATS.submissions / FORM_STATS.views) * 100).toFixed(1).replace(".", ",");
  return (
    <FormShell>
      <KpiStrip
        items={[
          { label: "Vues du formulaire", value: numberFormat.format(FORM_STATS.views), detail: "sur 90 jours" },
          { label: "Envois", value: numberFormat.format(FORM_STATS.submissions), detail: "contacts créés ou enrichis" },
          { label: "Taux d'envoi", value: `${rate} %`, detail: "envois sur vues" },
          { label: "Dernière semaine", value: String(FORM_STATS.trend[FORM_STATS.trend.length - 1]), detail: "envois" },
        ]}
      />
      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Envois par semaine" description="8 dernières semaines">
          <LineChart
            labels={WEEKS}
            max={60}
            unit=""
            ariaLabel="Envois du formulaire par semaine sur 8 semaines"
            series={[
              {
                name: "Envois",
                values: FORM_STATS.trend,
                strokeClass: "stroke-primary",
                dotClass: "fill-primary",
                legendClass: "bg-primary",
              },
            ]}
          />
        </Panel>
        <Panel title="D'où viennent les envois" description="Page où le formulaire a été rempli">
          <BarList items={FORM_STATS.sources} />
        </Panel>
      </div>
    </FormShell>
  );
}
