import Link from "next/link";
import { redirect } from "next/navigation";

import { Waypoints } from "lucide-react";
import type { Metadata } from "next";

import { KpiStrip } from "@/components/kpi-strip";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { PeriodContent, PeriodNavigationProvider } from "@/components/period/period-context";
import { PeriodSelector } from "@/components/period/period-selector";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { parseDashboardPeriod, todayInParis } from "@/server/schemas/dashboard-period";
import { getAttributionStats, getFirstAttributionDay } from "@/server/services/attribution";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { formatCount, formatPeriodRange } from "../tableau-de-bord/_components/dashboard-helpers";
import { formatConversion, isEmptyStats, orderRows } from "./_components/attribution-helpers";
import { ChannelTable } from "./_components/channel-table";

export const metadata: Metadata = { title: "Attribution" };

const PAGE_DESCRIPTION = "D'où viennent vos contacts, et lesquels deviennent clients.";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const today = todayInParis();
  const period = parseDashboardPeriod(await searchParams, today, await getFirstAttributionDay(ctx));
  const stats = await getAttributionStats(ctx, period);
  const rows = orderRows(stats.rows);
  const range = formatPeriodRange(period.from, period.to);
  const rangeLabel = range.charAt(0).toUpperCase() + range.slice(1);
  const isEmpty = isEmptyStats(stats.total);

  return (
    <PeriodNavigationProvider basePath="/attribution">
      <div className="space-y-6">
        <PageHeader title="Attribution" description={PAGE_DESCRIPTION} />

        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <PeriodSelector kind={period.kind} from={period.from} to={period.to} today={today} />
          <p className="text-muted-foreground text-sm tabular-nums">{rangeLabel}</p>
        </div>

        <PeriodContent>
          {isEmpty ? (
            <Empty className="border border-dashed" data-testid="attribution-empty">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Waypoints />
                </EmptyMedia>
                <EmptyTitle>Aucun passage sur cette période</EmptyTitle>
                <EmptyDescription>
                  Cette page se remplit quand des personnes passent par le lien public d'un quiz : chaque canal
                  (Facebook, WhatsApp, e-mail…) y apparaît avec ses visites, ses nouveaux contacts et ses clients.
                  Essayez une période plus large, ou partagez le lien d'un quiz publié.
                </EmptyDescription>
              </EmptyHeader>
              <EmptyContent>
                <Button asChild variant="outline" className="cursor-pointer">
                  <Link href="/lead-magnets">Ouvrir les quiz</Link>
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <>
              <KpiStrip
                items={[
                  { label: "Nouveaux contacts", value: formatCount(stats.total.newContacts), detail: "sur la période" },
                  { label: "Clients", value: formatCount(stats.total.clients), detail: "parmi ces nouveaux contacts" },
                  {
                    label: "Conversion",
                    value: formatConversion(stats.total.clients, stats.total.newContacts),
                    detail: "clients / nouveaux contacts",
                  },
                  { label: "Visites", value: formatCount(stats.total.visits), detail: "ouvertures des quiz publics" },
                ]}
              />

              <Panel
                title="Du canal au client"
                description="Les visites, démarrages, terminés et capturés comptent des passages (un contact peut en avoir plusieurs) ; les nouveaux contacts et les clients comptent des personnes, par leur premier canal."
              >
                <ChannelTable rows={rows} total={stats.total} from={period.from} to={period.to} />
                <p className="text-muted-foreground text-xs">
                  Sans lien tracké, un passage depuis WhatsApp ou une application mobile apparaît souvent en « Lien
                  direct ». Les passages d'un quiz supprimé ne sont plus comptés ; ses contacts restent attribués.
                </p>
              </Panel>
            </>
          )}
        </PeriodContent>
      </div>
    </PeriodNavigationProvider>
  );
}
