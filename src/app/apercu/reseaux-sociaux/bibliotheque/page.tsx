import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";
import { LIBRARY, type LibraryKind } from "@/mocks/social";

import { MockButton } from "../../_components/mock-button";
import { TAG_CLASSES } from "../../_components/tag-colors";
import { SocialTabs } from "../_components/social-tabs";

export const metadata: Metadata = { title: "Bibliothèque de contenus" };

/** Silhouette de l'élément : un rectangle teinté par type, sans contenu réel. */
function Thumb({ kind, color }: { kind: LibraryKind; color: keyof typeof TAG_CLASSES }) {
  const classes = TAG_CLASSES[color];
  return (
    <span aria-hidden className={cn("flex h-28 flex-col justify-end gap-1.5 rounded-md p-3", classes.pill)}>
      {kind === "Lot de hashtags" ? (
        <span className="font-medium text-sm">#coaching #leadership #équipe</span>
      ) : (
        <>
          <span className="block h-2 w-2/3 rounded-full bg-current opacity-50" />
          <span className="block h-2 w-5/6 rounded-full bg-current opacity-30" />
          {kind === "Modèle de texte" ? <span className="block h-2 w-1/2 rounded-full bg-current opacity-30" /> : null}
        </>
      )}
    </span>
  );
}

export default function Page() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Bibliothèque de contenus"
        description="Les textes, visuels et vidéos que vous réutilisez, rangés au même endroit."
        actions={<MockButton message="Aperçu : ouvrira l'ajout d'un contenu.">Ajouter un contenu</MockButton>}
      />
      <SocialTabs />

      <ul className="grid gap-x-8 gap-y-8 sm:grid-cols-2 xl:grid-cols-4">
        {LIBRARY.map((item) => (
          <li key={item.name} className="flex flex-col gap-3">
            <Thumb kind={item.kind} color={item.color} />
            <div className="space-y-0.5">
              <p className="font-medium text-sm">{item.name}</p>
              <p className="text-muted-foreground text-xs">
                {item.kind} · {item.detail}
              </p>
              <p className="text-muted-foreground text-xs">Utilisé dans {item.uses} publications</p>
            </div>
            <MockButton
              className="mt-auto self-start"
              variant="outline"
              size="sm"
              message={`Aperçu : insérera « ${item.name} » dans une publication.`}
            >
              Utiliser
            </MockButton>
          </li>
        ))}
      </ul>
    </div>
  );
}
