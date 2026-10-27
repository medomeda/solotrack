import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { can } from "@/server/services/permissions";
import { listPipelineStages } from "@/server/services/pipeline-stages";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { StagesManager } from "./_components/stages-manager";

export const metadata: Metadata = {
  title: "Étapes",
};

export default async function Page() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const stages = await listPipelineStages(ctx);
  const canConfigure = can(ctx.role, "configure");

  return (
    <div className="max-w-3xl space-y-4">
      <div>
        <h1 className="font-semibold text-2xl">Étapes</h1>
        <p className="text-muted-foreground text-sm">
          Organisez les étapes du parcours commercial. Elles apparaissent dans cet ordre dans le Kanban et sur la fiche
          contact.
        </p>
      </div>
      <StagesManager stages={stages} canConfigure={canConfigure} />
    </div>
  );
}
