import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { WEBINAR } from "@/mocks/lead-magnets";

import { MockButton } from "../../_components/mock-button";
import { StackedBars } from "../../_components/stacked-bars";
import { StatusBadge } from "../../_components/status-badge";
import { StepBars } from "../../_components/step-bars";
import { LeadMagnetTabs } from "../_components/lead-magnet-tabs";

export const metadata: Metadata = { title: "Webinaire" };

const DAY_LABELS = ["14 oct.", "15", "16", "17", "18", "19", "20", "21 oct.", "22", "23", "24", "25", "26", "27 oct."];

export default function Page() {
  const fill = Math.round((WEBINAR.registered / WEBINAR.capacity) * 100);
  const rows = WEBINAR.registrationsByDay.map((value, index) => ({
    week: DAY_LABELS[index] ?? String(index),
    values: [value],
  }));

  return (
    <div className="space-y-8">
      <PageHeader
        title={`Webinaire « ${WEBINAR.title} »`}
        description={
          <span className="flex flex-wrap items-center gap-2">
            <StatusBadge status="Programmé" />
            <span>{WEBINAR.when}</span>
          </span>
        }
        actions={
          <>
            <MockButton variant="outline" message="Aperçu : ouvrira la page d'inscription publique.">
              Page d'inscription
            </MockButton>
            <MockButton message="Aperçu : enverra une invitation à un segment.">Inviter un segment</MockButton>
          </>
        }
      />
      <LeadMagnetTabs />

      <dl className="grid grid-cols-2 divide-x border-y lg:grid-cols-4">
        <div className="space-y-1 py-4 pr-6">
          <dt className="text-muted-foreground text-sm">Inscrites</dt>
          <dd className="font-heading font-semibold text-3xl tabular-nums leading-9">
            {WEBINAR.registered}
            <span className="font-sans font-normal text-base text-muted-foreground"> / {WEBINAR.capacity}</span>
          </dd>
          <dd
            className="h-1 overflow-hidden rounded-full bg-muted"
            role="progressbar"
            aria-valuenow={fill}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Places remplies"
          >
            <span className="block h-full rounded-full bg-primary" style={{ width: `${fill}%` }} />
          </dd>
        </div>
        <div className="space-y-1 px-6 py-4">
          <dt className="text-muted-foreground text-sm">Nouveaux contacts</dt>
          <dd className="font-heading font-semibold text-3xl tabular-nums leading-9">{WEBINAR.newContacts}</dd>
          <dd className="text-muted-foreground text-xs">les autres existaient déjà dans la base</dd>
        </div>
        <div className="space-y-1 px-6 py-4">
          <dt className="text-muted-foreground text-sm">Présence à la dernière session</dt>
          <dd className="font-heading font-semibold text-3xl tabular-nums leading-9">
            {Math.round((WEBINAR.previous.present / WEBINAR.previous.registered) * 100)} %
          </dd>
          <dd className="text-muted-foreground text-xs">
            {WEBINAR.previous.present} sur {WEBINAR.previous.registered}
          </dd>
        </div>
        <div className="space-y-1 py-4 pl-6">
          <dt className="text-muted-foreground text-sm">Rendez-vous après la dernière session</dt>
          <dd className="font-heading font-semibold text-3xl tabular-nums leading-9">
            {WEBINAR.previous.appointments}
          </dd>
          <dd className="text-muted-foreground text-xs">session du {WEBINAR.previous.date}</dd>
        </div>
      </dl>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-10">
          <Panel title="Inscriptions par jour" description="14 derniers jours">
            <StackedBars
              series={["Inscriptions"]}
              colors={["orange"]}
              rows={rows}
              ariaLabel="Inscriptions au webinaire par jour sur 14 jours"
            />
          </Panel>
          <Panel title="Dernières inscriptions">
            <ul className="divide-y">
              {WEBINAR.registrants.map((person) => (
                <li key={person.name} className="flex items-center gap-3 py-2.5 first:pt-0 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{person.name}</span>
                    <span className="text-muted-foreground text-xs">{person.source}</span>
                  </span>
                  {person.isNew ? <StatusBadge status="Nouveau contact" /> : null}
                  <time className="w-20 shrink-0 text-right text-muted-foreground text-xs">{person.when}</time>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
        <div className="space-y-10">
          <Panel title="Rappels automatiques" description="Moins d'absences, sans y penser">
            <ol className="space-y-0 divide-y">
              {WEBINAR.reminders.map((reminder) => (
                <li key={reminder.when} className="flex items-start gap-3 py-3 first:pt-0 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{reminder.when}</span>
                    <span className="text-muted-foreground">{reminder.what}</span>
                  </span>
                  <StatusBadge status={reminder.status} />
                </li>
              ))}
            </ol>
          </Panel>
          <Panel title="Dernière session" description={`Le ${WEBINAR.previous.date}`}>
            <StepBars
              color="orange"
              steps={[
                { label: "Inscrites", value: WEBINAR.previous.registered },
                { label: "Présentes", value: WEBINAR.previous.present },
                { label: "Rendez-vous pris", value: WEBINAR.previous.appointments },
              ]}
            />
          </Panel>
        </div>
      </div>
    </div>
  );
}
