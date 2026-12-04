import Link from "next/link";
import { redirect } from "next/navigation";

import { ArrowLeft, Workflow } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { listSequences } from "@/server/services/email-sequences";
import { can } from "@/server/services/permissions";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { NewSequenceButton } from "./_components/new-sequence-button";
import { SequencesTable } from "./_components/sequences-table";

export const metadata: Metadata = { title: "Séquences" };

/** Emails > Séquences (épic 3.1, spec Phase 3 §13.6) : liste des Séquences du workspace. */
export default async function Page() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const sequences = await listSequences(ctx);
  const canWrite = can(ctx.role, "write");

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Link
          href="/emails"
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground sm:min-h-0"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
          Emails
        </Link>
        <PageHeader
          title="Séquences"
          description="Une Séquence est une suite d'e-mails qui part toute seule quand un contact reçoit une Étiquette ou termine un quiz. Seuls les contacts au consentement valide les reçoivent."
          actions={canWrite && sequences.length > 0 ? <NewSequenceButton /> : null}
        />
      </div>

      {sequences.length > 0 ? (
        <SequencesTable sequences={sequences} />
      ) : (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Workflow />
            </EmptyMedia>
            <EmptyTitle>Aucune Séquence</EmptyTitle>
            <EmptyDescription>
              Une Séquence envoie automatiquement une suite d'e-mails quand un contact reçoit une Étiquette ou termine
              un quiz. Par exemple : un e-mail de bienvenue tout de suite après le quiz, un conseil deux jours plus
              tard, une invitation à prendre rendez-vous trois jours après.
            </EmptyDescription>
          </EmptyHeader>
          {canWrite ? (
            <EmptyContent>
              <NewSequenceButton />
            </EmptyContent>
          ) : null}
        </Empty>
      )}
    </div>
  );
}
