import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { APPOINTMENT_STATS, APPOINTMENT_TYPES, formatHour, WEEK_APPOINTMENTS } from "@/mocks/appointments";

import { KpiStrip } from "../_components/kpi-strip";
import { MockButton } from "../_components/mock-button";
import { StatusBadge } from "../_components/status-badge";
import { ColorDot } from "../_components/tag-pill";
import { WeekCalendar } from "../_components/week-calendar";
import { RdvTabs } from "./_components/rdv-tabs";

export const metadata: Metadata = { title: "Rendez-vous" };

export default function Page() {
  const toConfirm = WEEK_APPOINTMENTS.filter((item) => item.status === "À confirmer");
  return (
    <div className="space-y-8">
      <PageHeader
        title="Rendez-vous"
        description="Semaine du 26 au 30 octobre. Chaque rendez-vous laisse une trace sur la fiche du contact."
        actions={
          <>
            <MockButton variant="outline" message="Aperçu : copiera le lien de votre page de réservation.">
              Copier mon lien
            </MockButton>
            <MockButton message="Aperçu : ouvrira la prise de rendez-vous manuelle pour un contact.">
              Nouveau rendez-vous
            </MockButton>
          </>
        }
      />
      <RdvTabs />

      <KpiStrip
        items={[
          { label: "Rendez-vous cette semaine", value: String(APPOINTMENT_STATS.week), detail: "dont 2 à confirmer" },
          {
            label: "Taux de présence",
            value: `${APPOINTMENT_STATS.presenceRate} %`,
            detail: `${APPOINTMENT_STATS.noShowAvoided} absences évitées grâce aux rappels`,
          },
          { label: "Capture vers rendez-vous", value: APPOINTMENT_STATS.captureToAppointment, detail: "sur 30 jours" },
          { label: "Rendez-vous vers client", value: APPOINTMENT_STATS.appointmentToClient, detail: "sur 90 jours" },
        ]}
      />

      <div className="grid gap-10 xl:grid-cols-[minmax(0,3fr)_minmax(0,1fr)]">
        <Panel title="Agenda de la semaine" description="Aujourd'hui : mardi 27 octobre">
          <WeekCalendar appointments={WEEK_APPOINTMENTS} />
        </Panel>

        <div className="space-y-10">
          <Panel title="À confirmer" description="Le contact n'a pas encore répondu au rappel">
            <ul className="divide-y">
              {toConfirm.map((item) => (
                <li key={item.who} className="space-y-1 py-3 first:pt-0">
                  <p className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm">{item.who}</span>
                    <StatusBadge status={item.status} />
                  </p>
                  <p className="text-muted-foreground text-sm">
                    {item.type}, {formatHour(item.start)}
                  </p>
                  <MockButton variant="outline" size="sm" message={`Aperçu : relancera ${item.who} par e-mail.`}>
                    Relancer
                  </MockButton>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Types de rendez-vous">
            <ul className="space-y-3 text-sm">
              {APPOINTMENT_TYPES.map((type) => (
                <li key={type.name} className="flex items-center gap-2">
                  <ColorDot color={type.color} />
                  <span className="font-medium">{type.name}</span>
                  <span className="text-muted-foreground">{type.duration} min</span>
                </li>
              ))}
            </ul>
          </Panel>
        </div>
      </div>
    </div>
  );
}
