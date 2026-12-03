import Link from "next/link";
import { redirect } from "next/navigation";

import { ArrowLeft, LayoutTemplate } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { formatDate, templateUsageLabel } from "@/lib/email-ui";
import { listStarterTemplateSummaries } from "@/server/email/starter-templates";
import { listTemplates } from "@/server/services/email-templates";
import { can } from "@/server/services/permissions";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { TemplateActions } from "./_components/template-actions";
import { TemplatePreview, TemplatePreviewButton, TemplatePreviewSketch } from "./_components/template-preview";
import { UseStarterButton } from "./_components/use-starter-button";

export const metadata: Metadata = { title: "Modèles" };

/**
 * Emails > Modèles (épic 3.3, spec Phase 3 §12.4 et §12 bis.4) : « Modèles de départ » fournis par la plateforme,
 * puis « Vos Modèles » (ceux du workspace), actions selon le rôle.
 */
export default async function Page() {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const templates = await listTemplates(ctx);
  const starters = listStarterTemplateSummaries();
  const canWrite = can(ctx.role, "write");
  const canDelete = can(ctx.role, "delete");

  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <Link
          href="/emails"
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground sm:min-h-0"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
          Emails
        </Link>
        <PageHeader
          title="Modèles"
          description="Des mises en page réutilisables, pour gagner du temps et garder la même voix dans tous vos envois. Partez d'un Modèle de départ ou créez le vôtre depuis une Campagne ; l'utiliser crée un nouveau brouillon, le Modèle ne change pas."
          actions={
            canWrite ? (
              <Button asChild variant="outline" className="cursor-pointer">
                <Link href="/emails/campagnes">Créer depuis une Campagne</Link>
              </Button>
            ) : null
          }
        />
      </div>

      <section aria-labelledby="starters-heading" className="space-y-5">
        <div className="space-y-1">
          <h2 id="starters-heading" className="font-semibold text-base">
            Modèles de départ
          </h2>
          <p className="text-muted-foreground text-sm">
            Des points de départ rédigés pour vous. Remplacez les passages entre crochets avant d'envoyer.
          </p>
        </div>
        <ul className="grid gap-x-8 gap-y-10 sm:grid-cols-2 xl:grid-cols-3" aria-label="Modèles de départ">
          {starters.map((starter) => (
            <li key={starter.key} className="min-w-0 space-y-3" data-testid="starter-card">
              <TemplatePreview source={{ kind: "starter", key: starter.key, name: starter.name }} canWrite={canWrite}>
                <TemplatePreviewSketch blockTypes={starter.blockTypes} />
                <div className="min-w-0 space-y-0.5">
                  <h3 className="break-words font-medium text-sm">{starter.name}</h3>
                  <p className="text-muted-foreground text-xs">{starter.description}</p>
                  <p className="truncate text-muted-foreground text-xs" title={starter.subject}>
                    Objet : {starter.subject}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-1">
                  {canWrite ? <UseStarterButton starter={{ key: starter.key, name: starter.name }} /> : null}
                  <TemplatePreviewButton />
                </div>
              </TemplatePreview>
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="templates-heading" className="space-y-5 border-t pt-8">
        <h2 id="templates-heading" className="font-semibold text-base">
          Vos Modèles
        </h2>
        {templates.length === 0 ? (
          <Empty className="border border-dashed">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <LayoutTemplate />
              </EmptyMedia>
              <EmptyTitle>Aucun Modèle pour l'instant</EmptyTitle>
              <EmptyDescription>Ouvrez une Campagne et choisissez « Enregistrer comme Modèle ».</EmptyDescription>
            </EmptyHeader>
            <EmptyContent>
              <Button asChild variant="outline" className="cursor-pointer">
                <Link href="/emails/campagnes">Ouvrir les Campagnes</Link>
              </Button>
            </EmptyContent>
          </Empty>
        ) : (
          <ul className="grid gap-x-8 gap-y-10 sm:grid-cols-2 xl:grid-cols-3" aria-label="Vos Modèles">
            {templates.map((template) => (
              <li key={template.id} className="min-w-0 space-y-3" data-testid="template-card">
                <TemplatePreview
                  source={{ kind: "template", id: template.id, name: template.name }}
                  canWrite={canWrite}
                >
                  <TemplatePreviewSketch blockTypes={template.blockTypes} />
                  <div className="min-w-0 space-y-0.5">
                    <h3 className="break-words font-medium text-sm">{template.name}</h3>
                    {template.subject.trim() ? (
                      <p className="truncate text-muted-foreground text-xs" title={template.subject}>
                        Objet : {template.subject}
                      </p>
                    ) : null}
                    <p className="text-muted-foreground text-xs">{templateUsageLabel(template.usageCount)}</p>
                    <p className="text-muted-foreground text-xs">Mis à jour le {formatDate(template.updatedAt)}</p>
                  </div>
                  {canWrite ? (
                    <TemplateActions
                      template={{ id: template.id, name: template.name, usageCount: template.usageCount }}
                      canDelete={canDelete}
                    >
                      <TemplatePreviewButton />
                    </TemplateActions>
                  ) : (
                    <TemplatePreviewButton />
                  )}
                </TemplatePreview>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
