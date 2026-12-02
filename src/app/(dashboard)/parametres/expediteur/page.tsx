import { redirect } from "next/navigation";

import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { getEmailSettings } from "@/server/services/email-settings";
import { can } from "@/server/services/permissions";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { SenderForm } from "./_components/sender-form";

export const metadata: Metadata = { title: "Expéditeur" };

export default async function Page() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");
  const settings = await getEmailSettings(ctx);

  return (
    <div className="max-w-3xl space-y-6">
      <PageHeader
        title="Expéditeur"
        description="Qui écrit à vos contacts : nom affiché, adresse de réponse et identité légale, imprimée dans le pied de page de chaque e-mail."
      />
      <SenderForm settings={settings} canConfigure={can(ctx.role, "configure")} />
    </div>
  );
}
