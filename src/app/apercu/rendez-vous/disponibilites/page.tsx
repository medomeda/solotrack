import { CalendarCheck, Plus } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { AVAILABILITY, AVAILABILITY_RULES, BLOCKED_DATES, EXTERNAL_CALENDARS } from "@/mocks/appointments";

import { MockButton } from "../../_components/mock-button";
import { StatusBadge } from "../../_components/status-badge";
import { RdvTabs } from "../_components/rdv-tabs";

export const metadata: Metadata = { title: "Disponibilités" };

export default function Page() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Disponibilités"
        description="Les créneaux que vos contacts peuvent réserver. Tout ce qui est déjà pris dans vos agendas est retiré automatiquement."
        actions={<MockButton message="Aperçu : enregistrera vos horaires.">Enregistrer</MockButton>}
      />
      <RdvTabs />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Horaires de la semaine" description="Plusieurs plages par jour sont possibles">
          <ul className="divide-y">
            {AVAILABILITY.map((row) => (
              <li key={row.day} className="grid grid-cols-[7rem_minmax(0,1fr)_auto] items-center gap-3 py-3 first:pt-0">
                <span className="font-medium text-sm">{row.day}</span>
                {row.ranges.length > 0 ? (
                  <span className="flex flex-wrap gap-2">
                    {row.ranges.map((range) => (
                      <span key={range} className="rounded-md border bg-card px-3 py-1.5 text-sm tabular-nums">
                        {range}
                      </span>
                    ))}
                  </span>
                ) : (
                  <span className="text-muted-foreground text-sm">Indisponible</span>
                )}
                <MockButton
                  variant="ghost"
                  size="icon-sm"
                  aria-label={`Ajouter une plage le ${row.day.toLowerCase()}`}
                  message="Aperçu : ajoutera une plage horaire."
                >
                  <Plus className="size-4" strokeWidth={1.75} />
                </MockButton>
              </li>
            ))}
          </ul>
        </Panel>

        <div className="space-y-10">
          <Panel title="Règles de réservation">
            <dl className="divide-y text-sm">
              {AVAILABILITY_RULES.map((rule) => (
                <div key={rule.label} className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0">
                  <dt className="text-muted-foreground">{rule.label}</dt>
                  <dd className="font-medium">{rule.value}</dd>
                </div>
              ))}
            </dl>
          </Panel>
          <Panel title="Jours bloqués">
            <ul className="divide-y text-sm">
              {BLOCKED_DATES.map((item) => (
                <li key={item.date} className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0">
                  <span className="font-medium">{item.date}</span>
                  <span className="text-muted-foreground">{item.reason}</span>
                </li>
              ))}
            </ul>
            <MockButton variant="ghost" size="sm" message="Aperçu : bloquera une date ou une période.">
              <Plus className="size-4" strokeWidth={1.75} />
              Bloquer une date
            </MockButton>
          </Panel>
        </div>
      </div>

      <Panel
        title="Agendas connectés"
        description="Évite les doubles réservations : un créneau déjà pris ailleurs n'est jamais proposé"
      >
        <ul className="divide-y">
          {EXTERNAL_CALENDARS.map((calendar) => (
            <li key={calendar.name} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
              <p className="flex min-w-0 items-start gap-3">
                <CalendarCheck
                  className="mt-0.5 size-5 shrink-0 text-muted-foreground"
                  strokeWidth={1.75}
                  aria-hidden
                />
                <span>
                  <span className="block font-medium text-sm">{calendar.name}</span>
                  <span className="block text-muted-foreground text-sm">{calendar.detail}</span>
                </span>
              </p>
              <StatusBadge status="Connecté" />
            </li>
          ))}
        </ul>
        <MockButton variant="outline" size="sm" message="Aperçu : ouvrira la connexion d'un autre agenda.">
          Connecter un agenda
        </MockButton>
      </Panel>
    </div>
  );
}
