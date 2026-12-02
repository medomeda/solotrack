import Link from "next/link";
import { redirect } from "next/navigation";

import { ArrowRight, CircleAlert, CircleCheck, Mail } from "lucide-react";
import type { Metadata } from "next";

import { CampaignStatusBadge } from "@/components/emails/campaign-status-badge";
import { SimulatedBanner } from "@/components/emails/simulated-banner";
import { KpiStrip } from "@/components/kpi-strip";
import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { MARKETING_STATE_LABELS } from "@/lib/email-labels";
import {
  campaignDisplayStatus,
  formatDateTime,
  formatDay,
  formatNumber,
  plural,
  SENDER_FIELD_LABELS,
  summarizeProgress,
} from "@/lib/email-ui";
import { listCampaigns } from "@/server/services/email-campaigns";
import { effectiveLimits, getEmailSettings, loadEmailSettingsRow } from "@/server/services/email-settings";
import { getUsageSummary } from "@/server/services/email-usage";
import { countByMarketingState } from "@/server/services/marketing-eligibility";
import { can } from "@/server/services/permissions";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { NewCampaignButton } from "./_components/new-campaign-button";
import { UsageBar } from "./_components/usage-bar";

export const metadata: Metadata = { title: "Emails" };

const CONSENT_SEGMENTS = [
  { key: "valid", dot: "bg-tag-olive-dot" },
  { key: "unknown", dot: "bg-tag-ocre-dot" },
  { key: "unsubscribed", dot: "bg-tag-ardoise-dot" },
  { key: "unreachable", dot: "bg-tag-brique-dot" },
] as const;

export default async function Page() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const [consent, settings, settingsRow, campaigns] = await Promise.all([
    countByMarketingState(ctx.workspaceId),
    getEmailSettings(ctx),
    loadEmailSettingsRow(ctx.workspaceId),
    listCampaigns(ctx),
  ]);
  const usage = await getUsageSummary(ctx.workspaceId, effectiveLimits(settingsRow));
  const canWrite = can(ctx.role, "write");
  const canConfigure = can(ctx.role, "configure");
  const recent = campaigns.slice(0, 5);
  const total = Math.max(consent.total, 1);

  return (
    <div className="space-y-8">
      <PageHeader
        title="Emails"
        description="Écrire à vos contacts, dans le respect de leur consentement : chaque campagne ne part qu'aux contacts qui ont dit oui."
        actions={
          <>
            <Button asChild variant="outline" className="cursor-pointer">
              <Link href="/emails/campagnes">Toutes les campagnes</Link>
            </Button>
            {canWrite ? <NewCampaignButton /> : null}
          </>
        }
      />

      {settings.transport.isSimulated ? <SimulatedBanner /> : null}

      <KpiStrip
        items={[
          {
            label: MARKETING_STATE_LABELS.valid,
            value: formatNumber(consent.valid),
            detail: "peuvent recevoir vos e-mails",
          },
          {
            label: MARKETING_STATE_LABELS.unknown,
            value: formatNumber(consent.unknown),
            detail: "n'en reçoivent aucun",
          },
          { label: "Désinscrits", value: formatNumber(consent.unsubscribed), detail: "ne reçoivent plus rien" },
          { label: "Injoignables", value: formatNumber(consent.unreachable), detail: "adresses qui rebondissent" },
        ]}
      />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel
          title="Dernières campagnes"
          description="Les cinq plus récentes"
          action={
            recent.length > 0 ? (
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
          {recent.length === 0 ? (
            <Empty className="border border-dashed">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  <Mail />
                </EmptyMedia>
                <EmptyTitle>Aucune campagne pour le moment</EmptyTitle>
                <EmptyDescription>
                  Rédigez une newsletter, envoyez-vous un test, puis lancez-la vers un Segment ou des Étiquettes.
                </EmptyDescription>
              </EmptyHeader>
              {canWrite ? (
                <EmptyContent>
                  <NewCampaignButton />
                </EmptyContent>
              ) : null}
            </Empty>
          ) : (
            <ul className="divide-y">
              {recent.map((campaign) => {
                const progress = summarizeProgress(campaign.progress);
                return (
                  <li key={campaign.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-3 text-sm first:pt-0">
                    <span className="min-w-0 flex-1 basis-48">
                      <Link
                        href={`/emails/campagnes/${campaign.id}`}
                        className="block cursor-pointer truncate font-medium hover:underline"
                      >
                        {campaign.name}
                      </Link>
                      <span className="block truncate text-muted-foreground text-xs">
                        {campaign.subject || "Sans objet"} · {formatDateTime(campaign.launchedAt ?? campaign.updatedAt)}
                      </span>
                    </span>
                    {campaign.status === "draft" ? null : (
                      <span className="text-muted-foreground text-xs tabular-nums">
                        {formatNumber(progress.sent)} / {formatNumber(progress.total)}{" "}
                        {plural(progress.total, "envoyé", "envoyés")}
                      </span>
                    )}
                    <CampaignStatusBadge status={campaignDisplayStatus(campaign)} />
                  </li>
                );
              })}
            </ul>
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

      <Panel title="Bientôt" description="Prévus dans les prochains lots, visibles en aperçu avec des données fictives">
        <ul className="flex flex-wrap gap-x-6 gap-y-1 text-sm">
          {[
            { href: "/apercu/emails/sequences", label: "Séquences automatiques" },
            { href: "/apercu/emails/modeles", label: "Modèles" },
            { href: "/apercu/emails", label: "Statistiques d'engagement" },
          ].map((item) => (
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
  );
}
