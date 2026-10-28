import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import {
  CONTACTS_BY_NETWORK_COLORS,
  CONTACTS_BY_NETWORK_SERIES,
  CONTACTS_BY_NETWORK_WEEKS,
  ENGAGEMENT_SERIES,
  NETWORK_COLORS,
  REACH_SERIES,
  REACH_WEEKS,
  SOCIAL_FUNNEL,
  TOP_POSTS,
} from "@/mocks/social";

import { LineChart } from "../../_components/line-chart";
import { StackedBars } from "../../_components/stacked-bars";
import { StepBars } from "../../_components/step-bars";
import { ColorDot } from "../../_components/tag-pill";
import { SocialTabs } from "../_components/social-tabs";

export const metadata: Metadata = { title: "Statistiques sociales" };

const numberFormat = new Intl.NumberFormat("fr-FR");

export default function Page() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Statistiques"
        description="Ce qui fonctionne, et surtout ce qui amène des contacts : chaque lien porte son origine jusqu'à la fiche."
      />
      <SocialTabs />

      <div className="grid gap-10 lg:grid-cols-2">
        <Panel title="Portée et engagement" description="12 dernières semaines">
          <LineChart
            labels={REACH_WEEKS}
            max={10}
            unit=""
            ariaLabel="Portée hebdomadaire en milliers de personnes et taux d'engagement en pourcentage, sur 12 semaines"
            series={[
              {
                name: "Portée (en milliers)",
                values: REACH_SERIES,
                strokeClass: "stroke-primary",
                dotClass: "fill-primary",
                legendClass: "bg-primary",
              },
              {
                name: "Engagement (en %)",
                values: ENGAGEMENT_SERIES,
                strokeClass: "stroke-brand-terracotta",
                dotClass: "fill-brand-terracotta",
                legendClass: "bg-brand-terracotta",
              },
            ]}
          />
        </Panel>
        <Panel title="Contacts créés par réseau" description="8 dernières semaines">
          <StackedBars
            series={CONTACTS_BY_NETWORK_SERIES}
            colors={CONTACTS_BY_NETWORK_COLORS}
            rows={CONTACTS_BY_NETWORK_WEEKS}
            ariaLabel="Contacts créés par semaine et par réseau social sur 8 semaines"
          />
        </Panel>
      </div>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel title="De la publication au rendez-vous" description="30 derniers jours, tous réseaux">
          <StepBars steps={SOCIAL_FUNNEL} color="prune" />
        </Panel>
        <Panel title="Publications qui amènent des contacts" description="Classées par contacts créés">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-sm">
              <thead>
                <tr className="border-b text-left text-muted-foreground text-xs">
                  <th className="pb-2 font-medium">Publication</th>
                  <th className="pb-2 text-right font-medium">Portée</th>
                  <th className="pb-2 text-right font-medium">Clics</th>
                  <th className="pb-2 text-right font-medium">Contacts</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {TOP_POSTS.map((post) => (
                  <tr key={post.title} className="h-14">
                    <td className="pr-4">
                      <span className="block font-medium">{post.title}</span>
                      <span className="flex items-center gap-1.5 text-muted-foreground text-xs">
                        <ColorDot color={NETWORK_COLORS[post.network]} />
                        {post.network} · {post.date} · {post.link}
                      </span>
                    </td>
                    <td className="text-right tabular-nums">{numberFormat.format(post.reach)}</td>
                    <td className="text-right tabular-nums">{post.clicks}</td>
                    <td className="text-right font-medium tabular-nums">{post.contacts}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>
    </div>
  );
}
