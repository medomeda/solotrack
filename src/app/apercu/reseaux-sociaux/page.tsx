import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { NETWORK_COLORS, POSTS, SOCIAL_STATS } from "@/mocks/social";

import { KpiStrip } from "../_components/kpi-strip";
import { MockButton } from "../_components/mock-button";
import { MonthCalendar } from "../_components/month-calendar";
import { ColorDot } from "../_components/tag-pill";
import { SocialTabs } from "./_components/social-tabs";

export const metadata: Metadata = { title: "Réseaux sociaux" };

const numberFormat = new Intl.NumberFormat("fr-FR");

export default function Page() {
  const drafts = POSTS.filter((post) => post.status === "Brouillon").length;
  return (
    <div className="space-y-8">
      <PageHeader
        title="Réseaux sociaux"
        description="Planifier, publier et savoir quelle publication amène quel contact. Chaque lien est tracké vers le CRM."
        actions={<MockButton message="Aperçu : ouvrira l'éditeur de publication.">Nouvelle publication</MockButton>}
      />
      <SocialTabs />

      <KpiStrip
        items={[
          {
            label: "Publications programmées",
            value: String(SOCIAL_STATS.scheduled),
            detail: `${drafts} brouillons à finir`,
          },
          { label: "Portée", value: numberFormat.format(SOCIAL_STATS.reach30d), detail: "sur 30 jours" },
          { label: "Taux d'engagement", value: SOCIAL_STATS.engagementRate, detail: "moyenne sur 30 jours" },
          {
            label: "Contacts attribués",
            value: String(SOCIAL_STATS.contacts30d),
            detail: "venus d'une publication, sur 30 jours",
          },
        ]}
      />

      <Panel
        title="Calendrier éditorial"
        description="Du 26 octobre au 22 novembre. Trait pointillé : brouillon ; teinte atténuée : déjà publié."
        action={
          <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
            {(Object.keys(NETWORK_COLORS) as (keyof typeof NETWORK_COLORS)[]).map((network) => (
              <li key={network} className="flex items-center gap-1.5">
                <ColorDot color={NETWORK_COLORS[network]} />
                {network}
              </li>
            ))}
          </ul>
        }
      >
        <MonthCalendar posts={POSTS} todayOffset={1} />
      </Panel>
    </div>
  );
}
