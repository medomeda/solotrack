import { Clock, Video } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { cn } from "@/lib/utils";
import { APPOINTMENT_TYPES, BOOKING_MONTH, BOOKING_SLOTS, REMINDERS } from "@/mocks/appointments";

import { BrowserFrame } from "../../_components/browser-frame";
import { MockButton } from "../../_components/mock-button";
import { ColorDot } from "../../_components/tag-pill";
import { RdvTabs } from "../_components/rdv-tabs";

export const metadata: Metadata = { title: "Page de réservation" };

const WEEKDAYS = ["L", "M", "M", "J", "V", "S", "D"];

function MonthGrid() {
  const cells = [
    ...Array.from({ length: BOOKING_MONTH.firstWeekday }, () => null),
    ...Array.from({ length: BOOKING_MONTH.days }, (_, index) => index + 1),
  ];
  return (
    <div>
      <p className="mb-2 text-center font-medium text-sm">{BOOKING_MONTH.label}</p>
      <div className="grid grid-cols-7 gap-y-1 text-center text-xs">
        {WEEKDAYS.map((day, index) => (
          <span key={`${day}-${index.toString()}`} className="py-1 text-muted-foreground">
            {day}
          </span>
        ))}
        {cells.map((day, index) => {
          if (day === null) return <span key={`blank-${index.toString()}`} />;
          const isOpen = BOOKING_MONTH.openDays.includes(day);
          const isSelected = day === BOOKING_MONTH.selected;
          return (
            <span
              key={day}
              className={cn(
                "mx-auto flex size-8 items-center justify-center rounded-full tabular-nums",
                isOpen ? "bg-accent font-medium" : "text-muted-foreground/50",
                isSelected && "bg-primary text-primary-foreground",
              )}
            >
              {day}
            </span>
          );
        })}
      </div>
    </div>
  );
}

export default function Page() {
  const type = APPOINTMENT_TYPES[0];
  return (
    <div className="space-y-8">
      <PageHeader
        title="Page de réservation"
        description="Ce que voit un visiteur qui prend rendez-vous avec vous. Le contact est créé ou retrouvé à la réservation."
        actions={
          <MockButton variant="outline" message="Aperçu : ouvrira la page publique dans un nouvel onglet.">
            Ouvrir la page
          </MockButton>
        }
      />
      <RdvTabs />

      <div className="grid gap-10 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <BrowserFrame url="reservation.blm-consulting.test/medo/appel-decouverte">
          <div className="grid gap-8 md:grid-cols-[13rem_minmax(0,1fr)]">
            <div className="space-y-3">
              <span
                aria-hidden
                className="flex size-12 items-center justify-center rounded-full bg-primary font-heading font-semibold text-lg text-primary-foreground"
              >
                M
              </span>
              <p className="text-muted-foreground text-sm">BLM Consulting</p>
              <h3 className="font-heading font-semibold text-2xl leading-8">{type?.name}</h3>
              <ul className="space-y-1.5 text-muted-foreground text-sm">
                <li className="flex items-center gap-2">
                  <Clock className="size-4" strokeWidth={1.75} aria-hidden />
                  {type?.duration} minutes
                </li>
                <li className="flex items-center gap-2">
                  <Video className="size-4" strokeWidth={1.75} aria-hidden />
                  Lien de visio envoyé par e-mail
                </li>
              </ul>
              <p className="text-sm">{type?.description}</p>
            </div>
            <div className="grid gap-6 sm:grid-cols-[minmax(0,1fr)_9rem]">
              <MonthGrid />
              <div className="space-y-2">
                <p className="font-medium text-sm">Jeudi 29</p>
                <ul className="space-y-1.5">
                  {BOOKING_SLOTS.map((slot) => (
                    <li
                      key={slot.time}
                      className={cn(
                        "rounded-md border px-3 py-1.5 text-center text-sm tabular-nums",
                        slot.isTaken ? "border-dashed text-muted-foreground/50 line-through" : "font-medium",
                      )}
                    >
                      {slot.time}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </BrowserFrame>

        <div className="space-y-10">
          <Panel title="Types de rendez-vous" description="Chacun a sa durée, son lien et sa page">
            <ul className="divide-y">
              {APPOINTMENT_TYPES.map((item) => (
                <li key={item.name} className="space-y-0.5 py-3 first:pt-0">
                  <p className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 font-medium text-sm">
                      <ColorDot color={item.color} />
                      {item.name}
                    </span>
                    <span className="text-muted-foreground text-sm">{item.duration} min</span>
                  </p>
                  <p className="pl-4 text-muted-foreground text-xs">{item.mode}</p>
                </li>
              ))}
            </ul>
          </Panel>
          <Panel title="Rappels automatiques" description="Pour réduire les absences">
            <ol className="space-y-3 text-sm">
              {REMINDERS.map((reminder) => (
                <li key={reminder.when}>
                  <span className="block font-medium">
                    {reminder.when} <span className="font-normal text-muted-foreground">· {reminder.channel}</span>
                  </span>
                  <span className="block text-muted-foreground">{reminder.text}</span>
                </li>
              ))}
            </ol>
          </Panel>
        </div>
      </div>
    </div>
  );
}
