import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { CHALLENGE } from "@/mocks/lead-magnets";

import { MockButton } from "../../_components/mock-button";
import { StatusBadge } from "../../_components/status-badge";
import { StepBars } from "../../_components/step-bars";
import { LeadMagnetTabs } from "../_components/lead-magnet-tabs";

export const metadata: Metadata = { title: "Challenge" };

export default function Page() {
  const completed = CHALLENGE.days[CHALLENGE.days.length - 1]?.participants ?? 0;
  return (
    <div className="space-y-8">
      <PageHeader
        title={CHALLENGE.title}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status="Terminé" />
            <span>{CHALLENGE.dates}</span>
          </span>
        }
        actions={
          <MockButton variant="outline" message="Aperçu : dupliquera ce challenge pour une nouvelle session.">
            Dupliquer
          </MockButton>
        }
      />
      <LeadMagnetTabs />

      <dl className="grid grid-cols-2 divide-x border-y lg:grid-cols-4">
        {[
          { label: "Participantes", value: String(CHALLENGE.participants), note: "ont rejoint le jour 1" },
          {
            label: "Sont allées au bout",
            value: `${Math.round((completed / CHALLENGE.participants) * 100)} %`,
            note: `${completed} au jour 5`,
          },
          { label: "Rendez-vous pris", value: String(CHALLENGE.appointments), note: "après le jour 5" },
          { label: "Clientes", value: String(CHALLENGE.clients), note: "sur 30 jours" },
        ].map((item, index) => (
          <div key={item.label} className={`space-y-1 py-4 ${index === 0 ? "pr-6" : "px-6"}`}>
            <dt className="text-muted-foreground text-sm">{item.label}</dt>
            <dd className="font-heading font-semibold text-3xl tabular-nums leading-9">{item.value}</dd>
            <dd className="text-muted-foreground text-xs">{item.note}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Participation jour par jour" description="Qui reste, et qui ouvre l'e-mail du jour">
          <ol className="space-y-4">
            {CHALLENGE.days.map((day) => (
              <li key={day.day} className="space-y-1.5">
                <div className="flex items-baseline justify-between gap-4 text-sm">
                  <p className="min-w-0">
                    <span className="mr-2 text-muted-foreground tabular-nums">Jour {day.day}</span>
                    <span className="font-medium">{day.title}</span>
                  </p>
                  <p className="shrink-0 tabular-nums">
                    {day.participants}
                    <span className="ml-1.5 text-muted-foreground text-xs">{day.opens} % d'ouvertures</span>
                  </p>
                </div>
                <span className="block h-2 overflow-hidden rounded-full bg-muted" aria-hidden>
                  <span
                    className="block h-full rounded-full bg-tag-ocre-dot"
                    style={{ width: `${(day.participants / CHALLENGE.participants) * 100}%` }}
                  />
                </span>
              </li>
            ))}
          </ol>
        </Panel>
        <Panel title="Après le challenge" description="Ce que deviennent les participantes">
          <StepBars
            color="ocre"
            steps={[
              { label: "Participantes", value: CHALLENGE.participants },
              { label: "Jusqu'au jour 5", value: completed },
              { label: "Rendez-vous pris", value: CHALLENGE.appointments },
              { label: "Clientes", value: CHALLENGE.clients },
            ]}
          />
          <p className="mt-4 text-muted-foreground text-sm">
            Chaque participante reçoit l'étiquette « Challenge d'octobre » ; elle sert ensuite à cibler les e-mails.
          </p>
        </Panel>
      </div>
    </div>
  );
}
