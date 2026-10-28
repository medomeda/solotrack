import Link from "next/link";

import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { LEAD_MAGNETS } from "@/mocks/lead-magnets";

import { Sparkline } from "../_components/sparkline";
import { StatusBadge } from "../_components/status-badge";
import { ColorDot } from "../_components/tag-pill";
import { LeadMagnetTabs } from "./_components/lead-magnet-tabs";
import { RevealSplit } from "./_components/reveal-split";

export const metadata: Metadata = { title: "Lead magnets" };

const numberFormat = new Intl.NumberFormat("fr-FR");

export default function Page() {
  const totalContacts = LEAD_MAGNETS.reduce((sum, item) => sum + item.contacts, 0);
  return (
    <div className="space-y-8">
      <PageHeader
        title="Lead magnets"
        description={`Les points d'entrée de votre base : ${numberFormat.format(totalContacts)} contacts captés sur 90 jours. Chacun écrit dans la même fiche contact.`}
        actions={
          <Button asChild className="cursor-pointer">
            <Link href="/apercu/lead-magnets/nouveau">Nouveau lead magnet</Link>
          </Button>
        }
      />
      <LeadMagnetTabs />

      <Panel title="Vos lead magnets" description="Du visiteur au contact : 90 derniers jours">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground text-xs">
                <th className="pb-2 font-medium">Nom</th>
                <th className="pb-2 font-medium">Statut</th>
                <th className="pb-2 text-right font-medium">Visites</th>
                <th className="pb-2 text-right font-medium">Contacts</th>
                <th className="pb-2 text-right font-medium">Conversion</th>
                <th className="pb-2 pl-6 font-medium">8 semaines</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {LEAD_MAGNETS.map((item) => (
                <tr key={item.slug} className="h-14">
                  <td className="pr-4">
                    <Link
                      href={`/apercu/lead-magnets/${item.slug}`}
                      className="flex cursor-pointer items-center gap-2 font-medium hover:underline"
                    >
                      <ColorDot color={item.color} />
                      {item.name}
                    </Link>
                    <span className="block pl-4 text-muted-foreground text-xs">{item.kind}</span>
                  </td>
                  <td>
                    <StatusBadge status={item.status} />
                    <span className="block pt-0.5 text-muted-foreground text-xs">{item.statusDetail}</span>
                  </td>
                  <td className="text-right tabular-nums">{numberFormat.format(item.visits)}</td>
                  <td className="text-right font-medium tabular-nums">{numberFormat.format(item.contacts)}</td>
                  <td className="text-right tabular-nums">
                    {((item.contacts / item.visits) * 100).toFixed(1).replace(".", ",")} %
                  </td>
                  <td className="pl-6">
                    <Sparkline
                      values={item.trend}
                      color={item.color}
                      label={`Contacts captés par ${item.name}, 8 semaines`}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Le principe 70 / 30" description="La même règle pour tous vos lead magnets">
          <RevealSplit />
        </Panel>
        <Panel title="Ce qui se passe après la capture">
          <ol className="space-y-3 text-sm">
            <li>
              <span className="font-medium">1. Contact créé ou enrichi.</span>
              <span className="block text-muted-foreground">
                Même table, même contrat : un seul e-mail = une seule fiche.
              </span>
            </li>
            <li>
              <span className="font-medium">2. Origine et étiquettes posées.</span>
              <span className="block text-muted-foreground">
                Quiz, webinaire ou challenge : la provenance reste sur la fiche.
              </span>
            </li>
            <li>
              <span className="font-medium">3. Séquence déclenchée.</span>
              <span className="block text-muted-foreground">L'étiquette ajoutée lance le bon parcours d'e-mails.</span>
            </li>
          </ol>
        </Panel>
      </div>
    </div>
  );
}
