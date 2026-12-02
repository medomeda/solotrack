import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { ArrowLeft, FlaskConical } from "lucide-react";
import type { Metadata } from "next";
import { z } from "zod";

import { CampaignStatusBadge } from "@/components/emails/campaign-status-badge";
import { KpiStrip } from "@/components/kpi-strip";
import { Panel } from "@/components/panel";
import { SKIP_REASON_LABELS } from "@/lib/email-labels";
import {
  campaignDisplayStatus,
  EXCLUSION_ORDER,
  formatDateTime,
  formatDay,
  formatNumber,
  formatRate,
  MESSAGE_FILTERS,
  parseEditorStep,
  parseMessageFilter,
  parsePage,
  plural,
  summarizeProgress,
} from "@/lib/email-ui";
import { cn } from "@/lib/utils";
import { getBrandProfile } from "@/server/services/brand-profile";
import { listCampaignSelection } from "@/server/services/email-campaign-selection";
import { getCampaign, listCampaignMessages } from "@/server/services/email-campaigns";
import { getEmailSettings } from "@/server/services/email-settings";
import { getCampaignEngagement } from "@/server/services/email-stats";
import { can } from "@/server/services/permissions";
import { listSegments } from "@/server/services/segments";
import { listTagOptions } from "@/server/services/workspace-catalog";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { AutoRefresh } from "../../_components/auto-refresh";
import { ProgressBar } from "../_components/progress-bar";
import { CampaignEditor } from "./_components/campaign-editor";
import { MessagesTable } from "./_components/messages-table";
import { TrackingActions } from "./_components/tracking-actions";

export const metadata: Metadata = { title: "Campagne" };

/** Lien cliqué affiché sans paramètres d'adresse (jetons, identifiants) : domaine et chemin seulement, en texte simple. */
function displayLink(raw: string): string {
  try {
    const url = new URL(raw);
    const path = url.pathname === "/" ? "" : url.pathname;
    return `${url.hostname}${path}`;
  } catch {
    return "Lien";
  }
}

type PageProps = {
  params: Promise<{ id: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export default async function Page({ params, searchParams }: PageProps) {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  // Campagne d'un autre workspace : même réponse qu'une Campagne inexistante
  const campaign = await getCampaign(ctx, id);
  if (!campaign) notFound();
  const query = await searchParams;

  if (campaign.status === "draft") {
    const [settings, segments, tags, selection, brand] = await Promise.all([
      getEmailSettings(ctx),
      listSegments(ctx, { withCount: false }),
      listTagOptions(ctx),
      campaign.selectionCount > 0 ? listCampaignSelection(ctx, id) : Promise.resolve([]),
      getBrandProfile(ctx),
    ]);
    return (
      <CampaignEditor
        key={campaign.id}
        campaign={campaign}
        settings={settings}
        segments={segments.map((segment) => ({ id: segment.id, name: segment.name }))}
        tags={tags}
        selection={selection}
        hasLogo={brand.logoUrl !== null}
        initialStep={parseEditorStep(query.etape)}
        canWrite={can(ctx.role, "write")}
        canSend={can(ctx.role, "send")}
      />
    );
  }

  const filter = parseMessageFilter(query.statut);
  const page = parsePage(query.page);
  const messages = await listCampaignMessages(ctx, {
    campaignId: id,
    status: filter === "all" ? undefined : filter,
    page,
  });

  const engagement = await getCampaignEngagement(ctx, id);
  const status = campaignDisplayStatus(campaign);
  const progress = summarizeProgress(campaign.progress);
  const excludedTotal = Object.values(campaign.excludedCounts ?? {}).reduce((sum, value) => sum + value, 0);
  const hrefFor = (nextFilter: string, nextPage: number) => {
    const params = new URLSearchParams();
    if (nextFilter !== "all") params.set("statut", nextFilter);
    if (nextPage > 1) params.set("page", String(nextPage));
    const search = params.toString();
    return `/emails/campagnes/${id}${search ? `?${search}` : ""}`;
  };

  return (
    <div className="space-y-8">
      <AutoRefresh everyMs={4000} isActive={campaign.status === "sending"} />
      <div className="space-y-4">
        <Link
          href="/emails/campagnes"
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground sm:min-h-0"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
          Campagnes
        </Link>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <p className="text-muted-foreground text-xs">Campagne</p>
            <h1 className="break-words font-semibold text-3xl leading-9">{campaign.name}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <CampaignStatusBadge status={status} />
              {campaign.isSimulated ? (
                <span className="inline-flex h-[22px] items-center gap-1 rounded-full bg-info-subtle px-2 font-medium text-info text-xs">
                  <FlaskConical className="size-3" aria-hidden />
                  Simulé
                </span>
              ) : null}
              <span className="text-muted-foreground text-sm">
                Lancée le {formatDateTime(campaign.launchedAt)}
                {campaign.cancelledAt ? `, annulée le ${formatDateTime(campaign.cancelledAt)}` : ""}
              </span>
            </div>
          </div>
          <TrackingActions
            campaignId={id}
            name={campaign.name}
            status={campaign.status}
            pendingCount={progress.pending}
            failedCount={progress.failed}
            canWrite={can(ctx.role, "write")}
            canSend={can(ctx.role, "send")}
            canDelete={can(ctx.role, "delete")}
          />
        </header>
      </div>

      <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
        <dt className="text-muted-foreground">Objet</dt>
        <dd className="break-words font-medium">{campaign.subject || "Aucun objet"}</dd>
        <dt className="text-muted-foreground">Destinataires</dt>
        <dd>{campaign.targetLabel ?? "—"}</dd>
      </dl>

      <Panel title="Avancement" description="Mis à jour automatiquement tant que l'envoi est en cours">
        <div className="space-y-4">
          <div className="space-y-2">
            <p data-testid="progress-text" className="text-base">
              <strong className="font-semibold tabular-nums">{formatNumber(progress.sent)}</strong> envoyés sur{" "}
              <strong className="font-semibold tabular-nums">{formatNumber(progress.total)}</strong>
              {progress.failed > 0 ? (
                <>
                  , <span className="text-destructive tabular-nums">{formatNumber(progress.failed)} en échec</span>
                </>
              ) : null}
            </p>
            <ProgressBar percent={progress.percent} label="Avancement de l'envoi" />
          </div>
          {campaign.status === "sending" && campaign.resumesOn ? (
            <p role="status" className="text-sm text-warning">
              Le plafond d'envoi est atteint : {formatNumber(progress.pending)}{" "}
              {plural(progress.pending, "message part", "messages partiront")} automatiquement le{" "}
              {formatDay(campaign.resumesOn)}. Rien n'est perdu.
            </p>
          ) : null}
          {campaign.status === "sending" && !campaign.resumesOn && progress.pending > 0 ? (
            <p role="status" className="text-muted-foreground text-sm">
              Envoi en cours : vous pouvez fermer cette page, il continue en arrière-plan.
            </p>
          ) : null}
          <dl className="grid grid-cols-2 gap-4 border-y py-4 sm:grid-cols-5">
            {[
              { label: "Envoyés", value: progress.sent },
              { label: "En attente", value: progress.pending },
              { label: "Échecs", value: progress.failed },
              { label: "Annulés", value: progress.cancelled },
              { label: "Exclus", value: excludedTotal },
            ].map((item) => (
              <div key={item.label}>
                <dt className="text-muted-foreground text-xs">{item.label}</dt>
                <dd className="font-heading font-semibold text-2xl tabular-nums leading-8">
                  {formatNumber(item.value)}
                </dd>
              </div>
            ))}
          </dl>
          {excludedTotal > 0 ? (
            <p className="text-muted-foreground text-sm">
              Exclus au lancement :{" "}
              {EXCLUSION_ORDER.filter((reason) => (campaign.excludedCounts?.[reason] ?? 0) > 0)
                .map(
                  (reason) =>
                    `${SKIP_REASON_LABELS[reason].toLowerCase()} ${formatNumber(campaign.excludedCounts?.[reason] ?? 0)}`,
                )
                .join(", ")}
              .
            </p>
          ) : null}
        </div>
      </Panel>

      {engagement && engagement.sent > 0 ? (
        <Panel
          title="Statistiques d'engagement"
          description="Taux calculés sur les messages délivrés ; les clics comptent chaque destinataire une seule fois"
        >
          <div className="space-y-4" data-testid="campaign-stats">
            <KpiStrip
              items={[
                {
                  label: "Délivrés",
                  value: formatNumber(engagement.delivered),
                  detail: `${formatRate(engagement.deliveredRate)} des envoyés`,
                },
                {
                  label: "Clics",
                  value: formatNumber(engagement.uniqueClicks),
                  detail: `${formatRate(engagement.clickRate)} des délivrés · ${formatNumber(engagement.totalClicks)} au total · indicatif`,
                },
                {
                  label: "Désinscriptions",
                  value: formatNumber(engagement.unsubscribed),
                  detail: `${formatRate(engagement.unsubscribeRate)} des délivrés`,
                },
                {
                  label: "Rebonds",
                  value: formatNumber(engagement.bounced),
                  detail: `${formatNumber(engagement.complained)} ${plural(engagement.complained, "plainte", "plaintes")}`,
                },
              ]}
            />
            {engagement.tracksOpens ? (
              <p className="text-sm">
                <span className="text-muted-foreground">Ouvertures (indicatif) : </span>
                <span className="font-medium tabular-nums">{formatNumber(engagement.uniqueOpens ?? 0)}</span>{" "}
                <span className="text-muted-foreground">({formatRate(engagement.openRate ?? null)} des délivrés)</span>
              </p>
            ) : null}
            <p className="text-muted-foreground text-xs">
              Un clic peut venir d'un scanner de liens de messagerie professionnelle : ce chiffre est indicatif.
            </p>
            {engagement.topLinks.length > 0 ? (
              <div className="space-y-2">
                <h4 className="font-medium text-sm">Liens les plus cliqués</h4>
                <ol className="divide-y text-sm">
                  {engagement.topLinks.map((item) => (
                    <li key={item.link} className="flex items-center justify-between gap-4 py-2">
                      <span className="min-w-0 break-all">{displayLink(item.link)}</span>
                      <span className="shrink-0 text-muted-foreground tabular-nums">
                        {formatNumber(item.uniqueClicks)} {plural(item.uniqueClicks, "destinataire", "destinataires")}
                      </span>
                    </li>
                  ))}
                </ol>
              </div>
            ) : null}
          </div>
        </Panel>
      ) : null}

      <Panel title="Messages" description="Un message par destinataire, avec le motif des échecs et des exclusions">
        <div className="space-y-4">
          <nav aria-label="Filtrer les messages par statut" className="flex gap-1 overflow-x-auto border-b">
            {MESSAGE_FILTERS.map((item) => {
              const isActive = item.value === filter;
              return (
                <Link
                  key={item.value}
                  href={hrefFor(item.value, 1)}
                  aria-current={isActive ? "page" : undefined}
                  className={cn(
                    "-mb-px shrink-0 cursor-pointer border-b-2 px-3 py-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:py-2.5",
                    isActive
                      ? "border-primary font-medium text-foreground"
                      : "border-transparent text-muted-foreground hover:text-foreground",
                  )}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
          {messages.success ? (
            messages.data.items.length > 0 ? (
              <>
                <MessagesTable campaignId={id} messages={messages.data.items} />
                {messages.data.totalPages > 1 ? (
                  <div className="flex items-center justify-between gap-2 text-sm">
                    {messages.data.page > 1 ? (
                      <Link
                        href={hrefFor(filter, messages.data.page - 1)}
                        className="inline-flex min-h-11 cursor-pointer items-center text-primary underline-offset-4 hover:underline"
                      >
                        Page précédente
                      </Link>
                    ) : (
                      <span />
                    )}
                    <span className="text-muted-foreground tabular-nums">
                      Page {messages.data.page} sur {messages.data.totalPages} · {formatNumber(messages.data.total)}{" "}
                      messages
                    </span>
                    {messages.data.page < messages.data.totalPages ? (
                      <Link
                        href={hrefFor(filter, messages.data.page + 1)}
                        className="inline-flex min-h-11 cursor-pointer items-center text-primary underline-offset-4 hover:underline"
                      >
                        Page suivante
                      </Link>
                    ) : (
                      <span />
                    )}
                  </div>
                ) : null}
              </>
            ) : (
              <p className="py-6 text-center text-muted-foreground text-sm">Aucun message avec ce statut.</p>
            )
          ) : (
            <p role="alert" className="text-destructive text-sm">
              Impossible de charger les messages : {messages.error}. Rechargez la page.
            </p>
          )}
        </div>
      </Panel>
    </div>
  );
}
