import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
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
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Étapes"
        description="Organisez les étapes du Parcours. Elles apparaissent dans cet ordre dans le Parcours et sur la fiche contact."
      />
      <StagesManager stages={stages} canConfigure={canConfigure} />
    </div>
  );
}
