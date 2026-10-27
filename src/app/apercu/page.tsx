import Link from "next/link";

import { Upload } from "lucide-react";
import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import {
  MOCK_TODAY,
  NEW_CONTACT_COLORS,
  NEW_CONTACT_SERIES,
  NEW_CONTACTS_BY_WEEK,
  TODO_TODAY,
} from "@/mocks/dashboard";

import { ActivityFeed } from "./_components/activity-feed";
import { FunnelBars } from "./_components/funnel-bars";
import { MockButton } from "./_components/mock-button";
import { PageHeader } from "./_components/page-header";
import { Panel } from "./_components/panel";
import { ReplacedTools } from "./_components/replaced-tools";
import { StackedBars } from "./_components/stacked-bars";
import { SuccessStrip } from "./_components/success-strip";
import { TodoToday } from "./_components/todo-today";
import { UpcomingAppointments } from "./_components/upcoming-appointments";

export const metadata: Metadata = { title: "Tableau de bord" };

export default function Page() {
  const lastFourWeeks = NEW_CONTACTS_BY_WEEK.slice(-4).reduce(
    (sum, row) => sum + row.values.reduce((rowSum, value) => rowSum + value, 0),
    0,
  );

  return (
    <div className="space-y-8">
      <PageHeader
        title="Tableau de bord"
        description={`${MOCK_TODAY} · ${TODO_TODAY.length} personnes à contacter aujourd'hui, ${lastFourWeeks} nouveaux contacts sur 4 semaines.`}
        actions={
          <>
            <Button asChild variant="outline" className="cursor-pointer">
              <Link href="/contacts/import">
                <Upload className="size-4" strokeWidth={1.75} />
                Importer des contacts
              </Link>
            </Button>
            <MockButton message="Aperçu : ouvrira le formulaire de création d'un contact.">Nouveau contact</MockButton>
          </>
        }
      />

      <SuccessStrip />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-10">
          <Panel title="Nouveaux contacts par origine" description="12 dernières semaines">
            <StackedBars
              series={NEW_CONTACT_SERIES}
              colors={NEW_CONTACT_COLORS}
              rows={NEW_CONTACTS_BY_WEEK}
              ariaLabel="Nouveaux contacts par semaine et par origine sur 12 semaines"
            />
          </Panel>
          <Panel title="Parcours" description="Où en sont les 5 012 contacts de la base">
            <FunnelBars />
          </Panel>
          <Panel title="Activité récente" description="Tous modules confondus">
            <ActivityFeed />
          </Panel>
        </div>

        <div className="space-y-10">
          <Panel
            title="À contacter aujourd'hui"
            description="Classés par potentiel, avec la raison"
            action={
              <Link
                href="/apercu/segments"
                className="cursor-pointer text-primary text-sm underline underline-offset-4"
              >
                Voir les segments
              </Link>
            }
          >
            <TodoToday />
          </Panel>
          <Panel title="Prochains rendez-vous">
            <UpcomingAppointments />
          </Panel>
          <Panel title="Ce que la plateforme remplace" description="La pile d'outils actuelle, phase par phase">
            <ReplacedTools />
          </Panel>
        </div>
      </div>
    </div>
  );
}
