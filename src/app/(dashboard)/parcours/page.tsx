import Link from "next/link";
import { redirect } from "next/navigation";

import { Kanban, Settings2 } from "lucide-react";
import type { Metadata } from "next";

import { NewContactDialog } from "@/components/contacts/new-contact-dialog";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { listKanban } from "@/server/services/contacts";
import { can } from "@/server/services/permissions";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { KanbanBoard } from "./_components/kanban-board";

export const metadata: Metadata = {
  title: "Parcours",
};

export default async function Page() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const columns = await listKanban(ctx);
  const canWrite = can(ctx.role, "write");
  const canConfigure = can(ctx.role, "configure");
  const stages = columns.map((column) => column.stage);
  const total = columns.reduce((sum, column) => sum + column.total, 0);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Parcours"
        description={`${total} ${total > 1 ? "contacts" : "contact"} répartis par étape`}
        actions={
          <>
            {canConfigure ? (
              <Button variant="outline" className="cursor-pointer" asChild>
                <Link href="/parametres/etapes">
                  <Settings2 />
                  Gérer les étapes
                </Link>
              </Button>
            ) : null}
            {canWrite ? <NewContactDialog stages={stages} variant="outline" /> : null}
          </>
        }
      />

      {columns.length === 0 ? (
        <Empty className="border border-dashed">
          <EmptyHeader>
            <EmptyMedia variant="icon">
              <Kanban />
            </EmptyMedia>
            <EmptyTitle>Aucune étape configurée</EmptyTitle>
            <EmptyDescription>
              {canConfigure
                ? "Créez au moins une étape pour organiser vos contacts dans le Parcours."
                : "Aucune étape n'a encore été configurée dans cet espace de travail."}
            </EmptyDescription>
          </EmptyHeader>
          {canConfigure ? (
            <EmptyContent>
              <Button className="cursor-pointer" asChild>
                <Link href="/parametres/etapes">Configurer les étapes</Link>
              </Button>
            </EmptyContent>
          ) : null}
        </Empty>
      ) : (
        <KanbanBoard columns={columns} canWrite={canWrite} />
      )}
    </div>
  );
}
