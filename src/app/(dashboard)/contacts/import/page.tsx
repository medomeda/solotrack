import Link from "next/link";
import { redirect } from "next/navigation";

import { ArrowLeft, ShieldAlert, Workflow } from "lucide-react";
import type { Metadata } from "next";

import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { can } from "@/server/services/permissions";
import { listStageOptions } from "@/server/services/workspace-catalog";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { ImportWizard } from "./_components/import-wizard";

export const metadata: Metadata = {
  title: "Importer des contacts",
};

export default async function Page() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  if (!can(ctx.role, "write")) {
    return (
      <Empty className="border border-dashed">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <ShieldAlert />
          </EmptyMedia>
          <EmptyTitle>Accès refusé</EmptyTitle>
          <EmptyDescription>
            Votre rôle est en lecture seule : il ne permet pas d'importer des contacts. Demandez à un administrateur ou
            à un éditeur de l'espace de travail.
          </EmptyDescription>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant="outline" className="cursor-pointer">
            <Link href="/contacts">Retour aux contacts</Link>
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  const stages = await listStageOptions(ctx);

  return (
    <div className="max-w-4xl space-y-4">
      <div className="space-y-2">
        <Button asChild variant="ghost" size="sm" className="-ml-2 cursor-pointer">
          <Link href="/contacts">
            <ArrowLeft />
            Contacts
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold">Importer des contacts</h1>
        <p className="text-muted-foreground text-sm">
          Importez un fichier CSV exporté depuis votre tableur ou un autre outil. Les contacts déjà présents (même
          e-mail) sont ignorés et leur fiche n'est pas modifiée.
        </p>
      </div>

      {stages.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Workflow />
            </EmptyMedia>
            <EmptyTitle>Créez d'abord une étape</EmptyTitle>
            <EmptyDescription>
              Les contacts importés sont placés dans la première étape du parcours commercial. Aucune étape n'existe
              encore dans cet espace de travail.
            </EmptyDescription>
          </EmptyHeader>
          <EmptyContent>
            <Button asChild className="cursor-pointer">
              <Link href="/parametres/etapes">Aller aux étapes</Link>
            </Button>
          </EmptyContent>
        </Empty>
      ) : (
        <ImportWizard />
      )}
    </div>
  );
}
