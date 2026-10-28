import Link from "next/link";

import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { CONSENT, EMAIL_STATS, SEQUENCES } from "@/mocks/emails";

import { LineChart } from "../_components/line-chart";
import { MockButton } from "../_components/mock-button";
import { StatusBadge } from "../_components/status-badge";
import { EmailTabs } from "./_components/email-tabs";

export const metadata: Metadata = { title: "Emails" };

const numberFormat = new Intl.NumberFormat("fr-FR");
const WEEKS = ["4 août", "11", "18", "25", "1 sept.", "8", "15", "22", "29", "6 oct.", "13", "20 oct."];

export default function Page() {
  const consentTotal = CONSENT.valid + CONSENT.unknown + CONSENT.unsubscribed;
  const share = (value: number) => `${(value / consentTotal) * 100}%`;
  return (
    <div className="space-y-8">
      <PageHeader
        title="Emails"
        description="Nourrir et convertir vos contacts : séquences automatiques déclenchées par le CRM, campagnes ponctuelles, statistiques d'engagement."
        actions={
          <>
            <MockButton variant="outline" message="Aperçu : ouvrira l'éditeur d'une nouvelle séquence.">
              Nouvelle séquence
            </MockButton>
            <MockButton message="Aperçu : ouvrira l'éditeur d'une nouvelle campagne.">Nouvelle campagne</MockButton>
          </>
        }
      />
      <EmailTabs />

      <dl className="grid grid-cols-2 divide-x border-y lg:grid-cols-4">
        {[
          { label: "E-mails envoyés", value: numberFormat.format(EMAIL_STATS.sent30d), note: "sur 30 jours" },
          { label: "Taux d'ouverture", value: `${EMAIL_STATS.openRate} %`, note: "moyenne sur 30 jours" },
          {
            label: "Taux de clic",
            value: `${String(EMAIL_STATS.clickRate).replace(".", ",")} %`,
            note: "moyenne sur 30 jours",
          },
          {
            label: "Désinscriptions",
            value: `${String(EMAIL_STATS.unsubscribeRate).replace(".", ",")} %`,
            note: `${CONSENT.unsubscribed30d} personnes ce mois-ci`,
          },
        ].map((item, index) => (
          <div key={item.label} className={`space-y-1 py-4 ${index === 0 ? "pr-6" : "px-6"}`}>
            <dt className="text-muted-foreground text-sm">{item.label}</dt>
            <dd className="font-heading font-semibold text-3xl tabular-nums leading-9">{item.value}</dd>
            <dd className="text-muted-foreground text-xs">{item.note}</dd>
          </div>
        ))}
      </dl>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Ouvertures et clics" description="12 dernières semaines">
          <LineChart
            labels={WEEKS}
            max={60}
            ariaLabel="Taux d'ouverture et taux de clic par semaine sur 12 semaines"
            series={[
              {
                name: "Ouvertures",
                values: EMAIL_STATS.openSeries,
                strokeClass: "stroke-primary",
                dotClass: "fill-primary",
                legendClass: "bg-primary",
              },
              {
                name: "Clics",
                values: EMAIL_STATS.clickSeries,
                strokeClass: "stroke-brand-terracotta",
                dotClass: "fill-brand-terracotta",
                legendClass: "bg-brand-terracotta",
              },
            ]}
          />
        </Panel>
        <Panel title="Consentement et désinscription" description="Conformité RGPD">
          <div className="space-y-4">
            <div
              className="flex h-3 overflow-hidden rounded-full bg-muted"
              role="img"
              aria-label="Répartition des consentements"
            >
              <span className="block bg-tag-olive-dot" style={{ width: share(CONSENT.valid) }} />
              <span className="block bg-tag-ocre-dot" style={{ width: share(CONSENT.unknown) }} />
              <span className="block bg-tag-ardoise-dot" style={{ width: share(CONSENT.unsubscribed) }} />
            </div>
            <ul className="space-y-2 text-sm">
              <li className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <span aria-hidden className="size-2 rounded-full bg-tag-olive-dot" />
                  Consentement valide
                </span>
                <span className="tabular-nums">{numberFormat.format(CONSENT.valid)}</span>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <span aria-hidden className="size-2 rounded-full bg-tag-ocre-dot" />
                  Consentement inconnu
                </span>
                <span className="tabular-nums">{numberFormat.format(CONSENT.unknown)}</span>
              </li>
              <li className="flex items-center justify-between gap-3">
                <span className="flex items-center gap-2">
                  <span aria-hidden className="size-2 rounded-full bg-tag-ardoise-dot" />
                  Désinscrits
                </span>
                <span className="tabular-nums">{numberFormat.format(CONSENT.unsubscribed)}</span>
              </li>
            </ul>
            <p className="text-muted-foreground text-xs">
              Les contacts au consentement inconnu, souvent issus d'un import, ne reçoivent aucune campagne tant que
              leur consentement n'est pas confirmé. Chaque e-mail contient un lien de désinscription.
            </p>
          </div>
        </Panel>
      </div>

      <Panel
        title="Séquences actives"
        description="Déclenchées par les étiquettes et les étapes du Parcours"
        action={
          <Link
            href="/apercu/emails/sequences"
            className="cursor-pointer text-primary text-sm underline underline-offset-4"
          >
            Toutes les séquences
          </Link>
        }
      >
        <ul className="divide-y">
          {SEQUENCES.slice(0, 4).map((sequence) => (
            <li key={sequence.id} className="flex flex-wrap items-center gap-x-6 gap-y-1 py-3 first:pt-0 text-sm">
              <span className="min-w-0 flex-1 basis-56">
                <span className="block font-medium">{sequence.name}</span>
                <span className="text-muted-foreground text-xs">{sequence.trigger}</span>
              </span>
              <span className="w-28 text-right tabular-nums">{numberFormat.format(sequence.enrolled)} inscrits</span>
              <span className="w-24 text-right tabular-nums">{sequence.openRate} % ouverts</span>
              <StatusBadge status={sequence.status} />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
