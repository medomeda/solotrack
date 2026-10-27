import type { Metadata } from "next";

import { ATTRIBUTION_CHANNELS, TOP_POSTS } from "@/mocks/attribution";

import { PageHeader } from "../_components/page-header";
import { Panel } from "../_components/panel";
import { ChannelTable } from "./_components/channel-table";
import { TrackedLinkBuilder } from "./_components/tracked-link-builder";

export const metadata: Metadata = { title: "Attribution" };

export default function Page() {
  const totalContacts = ATTRIBUTION_CHANNELS.reduce((sum, channel) => sum + channel.contacts, 0);
  return (
    <div className="space-y-8">
      <PageHeader
        title="Attribution"
        description={`D'où viennent vos contacts, et lesquels deviennent clients. ${totalContacts.toLocaleString("fr-FR")} contacts captés sur 90 jours, tous rattachés à une origine.`}
      />

      <Panel title="Du canal au client" description="Capture, rendez-vous pris, clients signés : 90 derniers jours">
        <ChannelTable channels={ATTRIBUTION_CHANNELS} />
      </Panel>

      <div className="grid gap-10 lg:grid-cols-2">
        <Panel
          title="Publications qui amènent le plus de contacts"
          description="Réseaux sociaux, liens trackés (Phase 5)"
        >
          <ol className="divide-y">
            {TOP_POSTS.map((post, index) => (
              <li key={post.title} className="flex items-start gap-3 py-3 first:pt-0">
                <span className="w-4 pt-0.5 text-muted-foreground text-sm tabular-nums">{index + 1}</span>
                <p className="min-w-0 flex-1">
                  <span className="block font-medium text-sm">{post.title}</span>
                  <span className="text-muted-foreground text-xs">
                    {post.network} · {post.date}
                  </span>
                </p>
                <p className="shrink-0 text-right text-sm tabular-nums">
                  {post.contacts}
                  <span className="block text-muted-foreground text-xs">contacts</span>
                </p>
              </li>
            ))}
          </ol>
        </Panel>
        <Panel title="Créer un lien tracké" description="Chaque lien porte son origine jusqu'à la fiche contact">
          <TrackedLinkBuilder />
        </Panel>
      </div>
    </div>
  );
}
