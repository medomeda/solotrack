import Link from "next/link";
import { redirect } from "next/navigation";

import { Mail, SearchX } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { CAMPAIGN_FILTERS, campaignFilterHref, filterCampaigns, parseCampaignFilter } from "@/lib/email-ui";
import { cn } from "@/lib/utils";
import { listStarterTemplateSummaries } from "@/server/email/starter-templates";
import { listCampaigns } from "@/server/services/email-campaigns";
import { listTemplates } from "@/server/services/email-templates";
import { can } from "@/server/services/permissions";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { EmailTabs } from "../_components/email-tabs";
import { NewCampaignButton } from "../_components/new-campaign-button";
import { CampaignsTable } from "./_components/campaigns-table";

export const metadata: Metadata = { title: "Campagnes" };

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const filter = parseCampaignFilter((await searchParams).statut);
  const canWrite = can(ctx.role, "write");
  const [all, templates] = await Promise.all([listCampaigns(ctx), canWrite ? listTemplates(ctx) : Promise.resolve([])]);
  const campaigns = filterCampaigns(all, filter);
  const templateChoices = templates.map(({ id, name, usageCount }) => ({ id, name, usageCount }));
  const starterChoices = canWrite
    ? listStarterTemplateSummaries().map(({ key, name, description }) => ({ key, name, description }))
    : [];
  const canAdmin = can(ctx.role, "delete");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Campagnes"
        description="Un envoi ponctuel à un Segment, des Étiquettes, une sélection de contacts ou tous les contacts éligibles. Seuls les contacts au consentement valide sont destinataires."
        actions={canWrite ? <NewCampaignButton templates={templateChoices} starters={starterChoices} /> : null}
      />
      <EmailTabs />

      {/* Filtre secondaire en pastilles, distinct des onglets du module placés juste au-dessus */}
      <nav aria-label="Filtrer par statut" className="-mt-2 flex gap-2 overflow-x-auto pb-1">
        {CAMPAIGN_FILTERS.map((item) => {
          const isActive = item.value === filter;
          return (
            <Link
              key={item.value}
              href={campaignFilterHref(item.value)}
              aria-current={isActive ? "true" : undefined}
              className={cn(
                "inline-flex min-h-10 shrink-0 cursor-pointer items-center rounded-full border px-3 text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring sm:min-h-8",
                isActive
                  ? "border-primary bg-accent font-medium text-foreground"
                  : "text-muted-foreground hover:bg-muted hover:text-foreground",
              )}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      {campaigns.length > 0 ? (
        <CampaignsTable campaigns={campaigns} canWrite={canWrite} canAdmin={canAdmin} />
      ) : filter !== "all" ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <SearchX />
            </EmptyMedia>
            <EmptyTitle>Aucune campagne avec ce statut</EmptyTitle>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild variant="outline" className="cursor-pointer">
              <Link href="/emails/campagnes">Voir toutes les campagnes</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Mail />
            </EmptyMedia>
            <EmptyTitle>Aucune campagne pour le moment</EmptyTitle>
            <EmptyDescription>
              Rédigez votre première newsletter : vous pourrez vous envoyer un test avant de l'envoyer à vos contacts.
            </EmptyDescription>
          </EmptyHeader>
          {canWrite ? (
            <EmptyContent>
              <NewCampaignButton templates={templateChoices} starters={starterChoices} />
            </EmptyContent>
          ) : null}
        </Empty>
      )}
    </div>
  );
}
