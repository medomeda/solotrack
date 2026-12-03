import Link from "next/link";
import { redirect } from "next/navigation";

import { ArrowRight, CircleAlert, CircleCheck, Mail } from "lucide-react";
import type { Metadata } from "next";

import { CampaignStatusBadge } from "@/components/emails/campaign-status-badge";
import { SimulatedBanner } from "@/components/emails/simulated-banner";
import { KpiStrip } from "@/components/kpi-strip";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { PeriodContent, PeriodNavigationProvider } from "@/components/period/period-context";
import { PeriodSelector } from "@/components/period/period-selector";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { MARKETING_STATE_LABELS } from "@/lib/email-labels";
import {
  campaignDisplayStatus,
  formatDateTime,
  formatDay,
  formatNumber,
  formatRate,
  SENDER_FIELD_LABELS,
} from "@/lib/email-ui";
import { listStarterTemplateSummaries } from "@/server/email/starter-templates";
import { parseDashboardPeriod, todayInParis } from "@/server/schemas/dashboard-period";
import { getFirstContactDay } from "@/server/services/dashboard";
import { listCampaigns } from "@/server/services/email-campaigns";
import { effectiveLimits, getEmailSettings, loadEmailSettingsRow } from "@/server/services/email-settings";
import { getEmailOverviewStats } from "@/server/services/email-stats";
import { listTemplates } from "@/server/services/email-templates";
import { getUsageSummary } from "@/server/services/email-usage";
import { countByMarketingState } from "@/server/services/marketing-eligibility";
import { can } from "@/server/services/permissions";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { NewCampaignButton } from "./_components/new-campaign-button";
import { UsageBar } from "./_components/usage-bar";
import { WeeklyChart } from "./_components/weekly-chart";

export const metadata: Metadata = { title: "Emails" };

const CONSENT_SEGMENTS = [
  { key: "valid", dot: "bg-tag-olive-dot" },
  { key: "unknown", dot: "bg-tag-ocre-dot" },
  { key: "unsubscribed", dot: "bg-tag-ardoise-dot" },
  { key: "unreachable", dot: "bg-tag-brique-dot" },
] as const;

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const today = todayInParis();
  const period = parseDashboardPeriod(await searchParams, today, await getFirstContactDay(ctx));
  const canWrite = can(ctx.role, "write");
  const [consent, settings, settingsRow, campaigns, overview, templates] = await Promise.all([
    countByMarketingState(ctx.workspaceId),
    getEmailSettings(ctx),
    loadEmailSettingsRow(ctx.workspaceId),
    listCampaigns(ctx),
    getEmailOverviewStats(ctx, period),
    canWrite ? listTemplates(ctx) : Promise.resolve([]),
  ]);
  const usage = await getUsageSummary(ctx.workspaceId, effectiveLimits(settingsRow));
  const templateChoices = templates.map(({ id, name, usageCount }) => ({ id, name, usageCount }));
  const starterChoices = canWrite
    ? listStarterTemplateSummaries().map(({ key, name, description }) => ({ key, name, description }))
    : [];
  const canConfigure = can(ctx.role, "configure");
  const { totals } = overview;
  const total = Math.max(consent.total, 1);

  return (
    <PeriodNavigationProvider basePath="/emails">
      <div className="space-y-8">
        <PageHeader
          title="Emails"
          description="Écrire à vos contacts, dans le respect de leur consentement : chaque campagne ne part qu'aux contacts qui ont dit oui."
          actions={
            <>
              <Button asChild variant="outline" className="cursor-pointer">
                <Link href="/emails/modeles">Modèles</Link>
              </Button>
              <Button asChild variant="outline" className="cursor-pointer">
                <Link href="/emails/campagnes">Toutes les campagnes</Link>
              </Button>
              {canWrite ? <NewCampaignButton templates={templateChoices} starters={starterChoices} /> : null}
            </>
          }
        />

        {settings.transport.isSimulated ? <SimulatedBanner /> : null}

        <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-6 gap-y-2">
          <PeriodSelector kind={period.kind} from={period.from} to={period.to} today={today} />
          <p className="text-muted-foreground text-sm tabular-nums">
            Du {formatDay(period.from)} au {formatDay(period.to)}
          </p>
        </div>

        <PeriodContent>
          <KpiStrip
            items={[
              { label: "Envoyés", value: formatNumber(totals.sent), detail: "e-mails de campagne remis" },
              {
                label: "Délivrés",
                value: formatNumber(totals.delivered),
                detail: `${formatRate(totals.deliveredRate)} des envoyés · ${formatNumber(totals.bounced)} rebonds, ${formatNumber(totals.complained)} plaintes`,
              },
              {
                label: "Clics",
                value: formatNumber(totals.uniqueClicks),
                detail: `${formatRate(totals.clickRate)} des délivrés · indicatif : certains clics viennent de scanners de liens`,
              },
              {
                label: "Désinscriptions",
                value: formatNumber(totals.unsubscribed),
                detail: `${formatRate(totals.unsubscribeRate)} des délivrés`,
              },
            ]}
          />
          {overview.tracksOpens ? (
            <p className="text-sm" data-testid="opens-line">
              <span className="text-muted-foreground">Ouvertures (indicatif) : </span>
              <span className="font-medium tabular-nums">{formatNumber(totals.uniqueOpens ?? 0)}</span>{" "}
              <span className="text-muted-foreground">({formatRate(totals.openRate ?? null)} des délivrés)</span>
            </p>
          ) : null}

          <Panel
            title="Douze dernières semaines"
            description="Envois et destinataires ayant cliqué, par semaine d'envoi"
          >
            <WeeklyChart points={overview.weekly} />
          </Panel>
        </PeriodContent>

        <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <Panel
            title="Campagnes de la période"
            description="Taux calculés sur les messages délivrés"
            action={
              campaigns.length > 0 ? (
                <Link
                  href="/emails/campagnes"
                  className="inline-flex min-h-11 cursor-pointer items-center gap-1 text-primary text-sm underline-offset-4 hover:underline sm:min-h-0"
                >
                  Voir tout
                  <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              ) : undefined
            }
          >
            {campaigns.length === 0 ? (
              <Empty className="border border-dashed">
                <EmptyHeader>
                  <EmptyMedia variant="icon">
                    <Mail />
                  </EmptyMedia>
                  <EmptyTitle>Aucune campagne pour le moment</EmptyTitle>
                  <EmptyDescription>
                    Rédigez une newsletter, envoyez-vous un test, puis lancez-la vers un Segment ou des Étiquettes. Les
                    statistiques apparaîtront ici dès les premiers envois.
                  </EmptyDescription>
                </EmptyHeader>
                {canWrite ? (
                  <EmptyContent>
                    <NewCampaignButton templates={templateChoices} starters={starterChoices} />
                  </EmptyContent>
                ) : null}
              </Empty>
            ) : overview.campaigns.length === 0 ? (
              <p className="py-6 text-center text-muted-foreground text-sm">Aucun envoi sur cette période.</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm" data-testid="period-campaigns">
                  <thead>
                    <tr className="border-b text-left text-muted-foreground text-xs">
                      <th scope="col" className="py-2 pr-3 font-medium">
                        Campagne
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Délivrés
                      </th>
                      <th scope="col" className="px-3 py-2 text-right font-medium">
                        Clics
                      </th>
                      <th scope="col" className="py-2 pl-3 text-right font-medium">
                        Désinscr.
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {overview.campaigns.slice(0, 10).map((row) => (
                      <tr key={row.campaignId}>
                        <td className="max-w-0 py-3 pr-3">
                          <Link
                            href={`/emails/campagnes/${row.campaignId}`}
                            className="block min-h-6 cursor-pointer break-words font-medium hover:underline"
                          >
                            {row.name}
                          </Link>
                          <span className="block text-muted-foreground text-xs">{formatNumber(row.sent)} envoyés</span>
                        </td>
                        <td className="px-3 py-3 text-right tabular-nums">{formatNumber(row.delivered)}</td>
                        <td className="px-3 py-3 text-right tabular-nums">
                          {formatNumber(row.uniqueClicks)}
                          <span className="block text-muted-foreground text-xs">{formatRate(row.clickRate)}</span>
                        </td>
                        <td className="py-3 pl-3 text-right tabular-nums">
                          {formatNumber(row.unsubscribed)}
                          <span className="block text-muted-foreground text-xs">{formatRate(row.unsubscribeRate)}</span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Panel>

          <div className="space-y-10">
            <Panel title="Expéditeur" description="Nom, adresse de réponse et identité légale de vos e-mails">
              {settings.isComplete ? (
                <div className="space-y-2 text-sm">
                  <p className="flex items-center gap-2">
                    <CircleCheck className="size-4 text-success" strokeWidth={1.75} aria-hidden />
                    <span className="font-medium">Expéditeur complet</span>
                  </p>
                  <p className="text-muted-foreground">
                    {settings.senderName} · réponses à {settings.replyToEmail}
                  </p>
                  {canConfigure ? (
                    <Link
                      href="/parametres/expediteur"
                      className="inline-block min-h-11 cursor-pointer text-primary underline-offset-4 hover:underline sm:min-h-0"
                    >
                      Modifier l'Expéditeur
                    </Link>
                  ) : null}
                </div>
              ) : (
                <div className="space-y-3 text-sm">
                  <p className="flex items-center gap-2">
                    <CircleAlert className="size-4 text-warning" strokeWidth={1.75} aria-hidden />
                    <span className="font-medium">Expéditeur à compléter</span>
                  </p>
                  <p className="text-muted-foreground">
                    Aucun e-mail ne peut partir, même de test, tant qu'il manque{" "}
                    {settings.missingFields.map((field) => SENDER_FIELD_LABELS[field]).join(", ")}.
                  </p>
                  <Button asChild variant="outline" className="cursor-pointer">
                    <Link href="/parametres/expediteur">Compléter l'Expéditeur</Link>
                  </Button>
                </div>
              )}
            </Panel>

            <Panel title="Plafond d'envoi" description="Au-delà, l'envoi reprend automatiquement le lendemain">
              <div className="space-y-4">
                <UsageBar label="Aujourd'hui" used={usage.dayReserved} limit={settings.effectiveDailyLimit} />
                <UsageBar label="Ce mois-ci" used={usage.monthReserved} limit={settings.effectiveMonthlyLimit} />
                {usage.resumesOn ? (
                  <p className="text-sm text-warning">
                    Plafond atteint : l'envoi reprend le {formatDay(usage.resumesOn)}.
                  </p>
                ) : null}
              </div>
            </Panel>
          </div>
        </div>

        <Panel title="Consentement et désinscription" description="Conformité RGPD">
          <div className="space-y-4">
            <div
              className="flex h-3 overflow-hidden rounded-full bg-muted"
              role="img"
              aria-label={`Répartition des consentements : ${CONSENT_SEGMENTS.map(
                (segment) => `${MARKETING_STATE_LABELS[segment.key]} ${consent[segment.key]}`,
              ).join(", ")}`}
            >
              {CONSENT_SEGMENTS.map((segment) => (
                <span
                  key={segment.key}
                  className={`block ${segment.dot}`}
                  style={{ width: `${(consent[segment.key] / total) * 100}%` }}
                />
              ))}
            </div>
            <ul className="grid gap-2 text-sm sm:grid-cols-2 lg:grid-cols-4">
              {CONSENT_SEGMENTS.map((segment) => (
                <li key={segment.key} className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2">
                    <span aria-hidden className={`size-2 rounded-full ${segment.dot}`} />
                    {MARKETING_STATE_LABELS[segment.key]}
                  </span>
                  <span className="tabular-nums">{formatNumber(consent[segment.key])}</span>
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground text-xs">
              Un contact au consentement inconnu, souvent issu d'un import, ne reçoit aucune campagne tant que son
              consentement n'est pas confirmé. Chaque e-mail contient un lien de désinscription.
            </p>
            <div className="flex flex-wrap gap-2">
              <Button asChild variant="outline" className="cursor-pointer">
                <Link href="/contacts?consent=unknown">Voir les contacts au consentement inconnu</Link>
              </Button>
              {canConfigure && consent.unknown > 0 ? (
                <Button asChild className="cursor-pointer">
                  <Link href="/emails/consentement">Enregistrer un consentement attesté</Link>
                </Button>
              ) : null}
            </div>
            {settings.quizConsentReviewedAt === null ? (
              <p className="flex items-start gap-2 rounded-md bg-warning-subtle px-4 py-3 text-sm text-warning">
                <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
                <span>
                  Avant d'écrire aux répondants de vos quiz, relisez le texte de consentement de vos quiz, puis
                  confirmez-le dans{" "}
                  <Link href="/parametres/expediteur" className="cursor-pointer underline underline-offset-4">
                    Paramètres &gt; Expéditeur
                  </Link>
                  .
                </span>
              </p>
            ) : null}
          </div>
        </Panel>

        <Panel
          title="Bientôt"
          description="Prévus dans les prochains lots, visibles en aperçu avec des données fictives"
        >
          <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
            {[{ href: "/apercu/emails/sequences", label: "Séquences automatiques" }].map((item) => (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className="inline-flex min-h-11 cursor-pointer items-center text-primary underline-offset-4 hover:underline sm:min-h-0"
                >
                  {item.label} (aperçu)
                </Link>
              </li>
            ))}
          </ul>
        </Panel>
      </div>
    </PeriodNavigationProvider>
  );
}
