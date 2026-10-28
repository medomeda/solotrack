import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { can } from "@/server/services/permissions";
import { listTagsWithCount } from "@/server/services/tags";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { TagsManager } from "./_components/tags-manager";

export const metadata: Metadata = {
  title: "Étiquettes",
};

export default async function Page() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const tags = await listTagsWithCount(ctx);
  const canConfigure = can(ctx.role, "configure");

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Étiquettes"
        description="Repérez vos contacts avec des Étiquettes colorées. Elles servent à filtrer la Liste des contacts et à agir sur plusieurs contacts à la fois."
      />
      <TagsManager tags={tags} canConfigure={canConfigure} />
    </div>
  );
}
