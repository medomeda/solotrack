import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { getBrandProfile } from "@/server/services/brand-profile";
import { can } from "@/server/services/permissions";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { BrandProfileForm } from "./_components/brand-profile-form";

export const metadata: Metadata = { title: "Profil de marque" };

export default async function Page() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const brand = await getBrandProfile(ctx);

  return (
    <div className="max-w-5xl space-y-6">
      <PageHeader
        title="Profil de marque"
        description="Nom affiché, logo et couleur principale : ils habillent les pages publiques de vos lead magnets (quiz)."
      />
      <BrandProfileForm brand={brand} canConfigure={can(ctx.role, "configure")} />
    </div>
  );
}
