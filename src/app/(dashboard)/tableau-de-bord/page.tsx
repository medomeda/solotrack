import type { ReactNode } from "react";

import Link from "next/link";
import { redirect } from "next/navigation";

import { ArrowRight, Users } from "lucide-react";
import type { Metadata } from "next";

import { KpiStrip } from "@/components/kpi-strip";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { PeriodContent, PeriodNavigationProvider } from "@/components/period/period-context";
import { PeriodSelector } from "@/components/period/period-selector";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { CONTACT_TAG_NONE } from "@/server/schemas/contact-filters";
import {
  DASHBOARD_PERIOD_LABELS,
  type DashboardPeriodKind,
  parseDashboardPeriod,
  todayInParis,
} from "@/server/schemas/dashboard-period";
import { getDashboardStats, getFirstContactDay } from "@/server/services/dashboard";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import {
  contactListHref,
  contactsLabel,
  describeTrend,
  formatCount,
  formatFullDate,
  formatPeriodRange,
  percentOf,
} from "./_components/dashboard-helpers";
import { DistributionList } from "./_components/distribution-list";
import { NewContactsChart } from "./_components/new-contacts-chart";
import { RecentContacts } from "./_components/recent-contacts";

export const metadata: Metadata = {
  title: "Tableau de bord",
};

const GRANULARITY_LABELS = { day: "Par jour", week: "Par semaine", month: "Par mois", year: "Par année" } as const;
const PAGE_DESCRIPTION = "Vos nouveaux contacts sur la période choisie, et l'état de toute votre base.";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const today = todayInParis();
  const period = parseDashboardPeriod(await searchParams, today, await getFirstContactDay(ctx));
  const stats = await getDashboardStats(ctx, period);
  const periodRange = formatPeriodRange(period.from, period.to);
  const periodRangeLabel = periodRange.charAt(0).toUpperCase() + periodRange.slice(1);

  if (stats.total === 0) {
    return (
      <div className="space-y-8">
        <PageHeader title="Tableau de bord" description={PAGE_DESCRIPTION} />
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Users />
            </EmptyMedia>
            <EmptyTitle>Votre base de contacts est vide</EmptyTitle>
            <EmptyDescription>
              Ce tableau de bord se remplira dès que vous aurez importé ou créé vos premiers contacts.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild variant="outline" className="cursor-pointer">
              <Link href="/contacts">Aller aux contacts</Link>
            </Button>
          </EmptyContent>
        </Empty>
      </div>
    );
  }

  const untagged = stats.total - stats.taggedCount;
  const periodLabel = describeOriginPeriod(period.kind);

  return (
    <PeriodNavigationProvider>
      <div className="space-y-6">
        <PageHeader title="Tableau de bord" description={PAGE_DESCRIPTION} />

        {/* Barre de période sur sa propre ligne : le sélecteur reste à gauche, les dates n'agissent pas sur sa position */}
        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <PeriodSelector kind={period.kind} from={period.from} to={period.to} today={today} />
          <p className="text-muted-foreground text-sm tabular-nums">{periodRangeLabel}</p>
        </div>

        <PeriodContent>
          <KpiStrip
            items={[
              {
                label: "Nouveaux contacts",
                value: formatCount(stats.newInPeriod),
                detail: period.hasPrevious
                  ? describeTrend(stats.newInPeriod, stats.newInPreviousPeriod)
                  : `depuis le ${formatFullDate(period.from)}`,
              },
              { label: "Contacts", value: formatCount(stats.total), detail: "dans toute la base" },
              {
                label: "Contacts segmentés",
                value: `${percentOf(stats.taggedCount, stats.total)} %`,
                detail: untagged > 0 ? `${contactsLabel(untagged)} sans étiquette` : "tous ont au moins une étiquette",
              },
              {
                label: "Clients et élèves",
                value: formatCount(stats.customerCount),
                detail: `${percentOf(stats.customerCount, stats.total)} % de la base`,
              },
            ]}
          />

          <div className="grid grid-cols-1 gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <div className="space-y-10">
              <Panel
                title="Nouveaux contacts"
                description={GRANULARITY_LABELS[period.granularity]}
                action={
                  <PanelLink href={contactListHref({ from: period.from, to: period.to })}>Voir la liste</PanelLink>
                }
              >
                <NewContactsChart buckets={stats.timeline} granularity={period.granularity} />
              </Panel>
              <Panel title="D'où viennent les nouveaux contacts" description={`Répartition par origine ${periodLabel}`}>
                {stats.newInPeriod === 0 ? (
                  <p className="text-muted-foreground text-sm">Aucun nouveau contact sur cette période.</p>
                ) : (
                  <DistributionList
                    label="Nouveaux contacts par origine"
                    total={stats.newInPeriod}
                    rows={stats.newBySource.map((row) => ({
                      key: row.id ?? "none",
                      label: row.name,
                      count: row.count,
                      href: row.id ? contactListHref({ source: row.id, from: period.from, to: period.to }) : null,
                    }))}
                  />
                )}
              </Panel>
              <Panel
                title="Où en sont vos contacts"
                description="Toute la base, par Étape du Parcours"
                action={<PanelLink href="/parcours">Ouvrir le Parcours</PanelLink>}
              >
                <DistributionList
                  label="Contacts par Étape"
                  total={stats.total}
                  rows={stats.byStage.map((row) => ({
                    key: row.id ?? "none",
                    label: row.name,
                    count: row.count,
                    color: row.color,
                    href: row.id ? contactListHref({ stage: row.id }) : null,
                  }))}
                />
              </Panel>
            </div>

            <div className="space-y-10">
              <Panel
                title="Derniers contacts"
                description="Les plus récemment créés"
                action={<PanelLink href="/contacts">Tous les contacts</PanelLink>}
              >
                <RecentContacts contacts={stats.recentContacts} />
              </Panel>
              <Panel title="Raccourcis">
                <ul className="space-y-2 text-sm">
                  {untagged > 0 ? (
                    <li>
                      <PanelLink href={contactListHref({ tag: CONTACT_TAG_NONE })}>
                        Les {formatCount(untagged)} contacts sans étiquette, à segmenter
                      </PanelLink>
                    </li>
                  ) : null}
                  <li>
                    <PanelLink href="/segments">Vos Segments enregistrés</PanelLink>
                  </li>
                </ul>
              </Panel>
            </div>
          </div>
        </PeriodContent>
      </div>
    </PeriodNavigationProvider>
  );
}

/** Fin de la phrase « Répartition par origine… » selon la période. */
function describeOriginPeriod(kind: DashboardPeriodKind): string {
  if (kind === "perso") return "sur la période";
  if (kind === "tout") return "depuis le premier contact";
  return `sur les ${DASHBOARD_PERIOD_LABELS[kind]}`;
}

function PanelLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <Link
      href={href}
      className="inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-sm text-primary text-sm underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      {children}
      <ArrowRight className="size-3.5" aria-hidden />
    </Link>
  );
}
