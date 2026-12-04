import Link from "next/link";
import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { pickFilters } from "@/app/(dashboard)/contacts/_components/contact-list-helpers";
import { PageHeader } from "@/components/page-header";
import { Empty, EmptyDescription, EmptyHeader, EmptyTitle } from "@/components/ui/empty";
import { DEFAULT_CONTACT_LIST_QUERY } from "@/server/schemas/contact-filters";
import { countByMarketingState } from "@/server/services/marketing-eligibility";
import { can } from "@/server/services/permissions";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { EmailTabs } from "../_components/email-tabs";
import { AttestationGate } from "./_components/attestation-gate";

export const metadata: Metadata = { title: "Consentement attesté" };

export default async function Page() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const header = (
    <>
      <PageHeader
        title="Consentement attesté"
        description="Rendre utilisable une base importée : vous attestez que ces personnes ont accepté de recevoir vos e-mails marketing."
      />
      <EmailTabs />
    </>
  );

  if (!can(ctx.role, "configure")) {
    return (
      <div className="space-y-6">
        {header}
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyTitle>Réservé aux administrateurs</EmptyTitle>
            <EmptyDescription>
              L'enregistrement d'un consentement attesté engage la responsable du traitement : seul un administrateur
              peut le faire.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      </div>
    );
  }

  const overview = await countByMarketingState(ctx.workspaceId);
  const scope = {
    kind: "filter" as const,
    query: { ...pickFilters({ ...DEFAULT_CONTACT_LIST_QUERY }), marketing: ["unknown" as const] },
    expectedCount: Math.max(overview.unknown, 1),
  };

  return (
    <div className="space-y-6">
      {header}
      <div className="max-w-3xl space-y-6">
        <AttestationGate unknownCount={overview.unknown} scope={scope} />
        <p className="text-muted-foreground text-sm">
          Pour n'attester qu'une partie de votre base, filtrez la{" "}
          <Link href="/contacts?consent=unknown" className="cursor-pointer text-primary underline underline-offset-4">
            Liste des contacts
          </Link>
          , sélectionnez les contacts concernés puis choisissez « Enregistrer un consentement ».
        </p>
      </div>
    </div>
  );
}
