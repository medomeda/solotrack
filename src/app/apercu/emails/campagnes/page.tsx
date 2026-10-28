import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { CAMPAIGNS } from "@/mocks/emails";

import { MockButton } from "../../_components/mock-button";
import { StatusBadge } from "../../_components/status-badge";
import { EmailTabs } from "../_components/email-tabs";

export const metadata: Metadata = { title: "Campagnes" };

const numberFormat = new Intl.NumberFormat("fr-FR");
const dash = "—";

export default function Page() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Campagnes"
        description="Un envoi ponctuel à un segment de votre base. Seuls les contacts au consentement valide sont destinataires."
        actions={
          <MockButton message="Aperçu : ouvrira l'éditeur d'une nouvelle campagne.">Nouvelle campagne</MockButton>
        }
      />
      <EmailTabs />

      <Panel title="Campagnes">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[50rem] text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground text-xs">
                <th className="pb-2 font-medium">Campagne</th>
                <th className="pb-2 font-medium">Segment</th>
                <th className="pb-2 font-medium">Envoi</th>
                <th className="pb-2 text-right font-medium">Destinataires</th>
                <th className="pb-2 text-right font-medium">Ouvertures</th>
                <th className="pb-2 text-right font-medium">Clics</th>
                <th className="pb-2 pl-6 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {CAMPAIGNS.map((campaign) => (
                <tr key={campaign.id} className="h-14">
                  <td className="pr-4 font-medium">{campaign.name}</td>
                  <td className="pr-4 text-muted-foreground">{campaign.segment}</td>
                  <td className="pr-4 text-muted-foreground">{campaign.date}</td>
                  <td className="text-right tabular-nums">{numberFormat.format(campaign.recipients)}</td>
                  <td className="text-right tabular-nums">
                    {campaign.openRate === null ? dash : `${campaign.openRate} %`}
                  </td>
                  <td className="text-right tabular-nums">
                    {campaign.clickRate === null ? dash : `${campaign.clickRate} %`}
                  </td>
                  <td className="pl-6">
                    <StatusBadge status={campaign.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
