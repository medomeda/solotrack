import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { can } from "@/server/services/permissions";
import { listSegments } from "@/server/services/segments";
import { listSourceOptions, listStageOptions, listTagOptions } from "@/server/services/workspace-catalog";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { SegmentsManager } from "./_components/segments-manager";

export const metadata: Metadata = {
  title: "Segments",
};

export default async function Page() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const [segments, stages, tags, sources] = await Promise.all([
    listSegments(ctx),
    listStageOptions(ctx),
    listTagOptions(ctx),
    listSourceOptions(ctx),
  ]);

  return (
    <div className="max-w-4xl space-y-6">
      <PageHeader
        title="Segments"
        description="Un Segment est un filtre de la Liste des contacts enregistré sous un nom. Son effectif se met à jour tout seul quand vos contacts changent."
      />
      <SegmentsManager
        segments={segments}
        catalog={{ stages, tags, sources }}
        canConfigure={can(ctx.role, "configure")}
      />
    </div>
  );
}
