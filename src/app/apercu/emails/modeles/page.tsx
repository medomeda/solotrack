import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { TEMPLATES } from "@/mocks/emails";

import { MockButton } from "../../_components/mock-button";
import { TAG_CLASSES } from "../../_components/tag-colors";
import { EmailTabs } from "../_components/email-tabs";

export const metadata: Metadata = { title: "Modèles" };

/** Silhouette d'e-mail : bandeau de couleur, titre et lignes de texte, sans contenu réel. */
function TemplateSketch({ color, variant }: { color: keyof typeof TAG_CLASSES; variant: number }) {
  const lines = variant % 3 === 0 ? [90, 82, 64] : variant % 3 === 1 ? [88, 70, 78, 50] : [76, 90];
  return (
    <div aria-hidden className="h-36 space-y-2 overflow-hidden rounded-md border bg-background p-3">
      <span className={`block h-1.5 w-1/3 rounded-full ${TAG_CLASSES[color].dot}`} />
      <span className="block h-2.5 w-3/4 rounded-sm bg-foreground/80" />
      {lines.map((width) => (
        <span key={width} className="block h-1.5 rounded-sm bg-muted-foreground/25" style={{ width: `${width}%` }} />
      ))}
      {variant % 2 === 0 ? <span className="mt-1 block h-5 w-20 rounded-sm bg-primary" /> : null}
    </div>
  );
}

export default function Page() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Modèles"
        description="Des mises en page réutilisables, pour gagner du temps et garder la même voix dans tous vos envois."
        actions={<MockButton message="Aperçu : ouvrira l'éditeur d'un nouveau modèle.">Nouveau modèle</MockButton>}
      />
      <EmailTabs />

      <ul className="grid gap-x-8 gap-y-10 sm:grid-cols-2 xl:grid-cols-3">
        {TEMPLATES.map((template, index) => (
          <li key={template.id} className="space-y-3">
            <TemplateSketch color={template.color} variant={index} />
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-sm">{template.name}</p>
                <p className="text-muted-foreground text-xs">
                  {template.kind} · utilisé dans {template.usedIn} {template.usedIn > 1 ? "envois" : "envoi"}
                </p>
              </div>
              <MockButton variant="ghost" size="sm" message="Aperçu : ouvrira ce modèle dans l'éditeur.">
                Utiliser
              </MockButton>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
