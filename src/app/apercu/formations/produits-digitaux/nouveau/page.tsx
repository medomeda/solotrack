import Link from "next/link";

import { ArrowLeft, ArrowRight } from "lucide-react";
import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { DIGITAL_TYPES } from "@/mocks/digital-products";

import { TAG_CLASSES } from "../../../_components/tag-colors";

export const metadata: Metadata = { title: "Nouveau produit digital" };

export default function Page() {
  return (
    <div className="space-y-8">
      <div className="space-y-4">
        <Link
          href="/apercu/formations/produits-digitaux"
          className="inline-flex cursor-pointer items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
          Produits digitaux
        </Link>
        <PageHeader
          title="Nouveau produit digital"
          description="Choisissez un type. Chacun a son constructeur : vous remplissez le contenu, la page de vente et le prix, puis vous publiez."
        />
      </div>

      <ul className="grid gap-x-8 gap-y-8 md:grid-cols-2 xl:grid-cols-4">
        {DIGITAL_TYPES.map((type) => (
          <li key={type.slug} className="flex flex-col gap-4 border-t-2 border-foreground/20 pt-4">
            <div className="space-y-1">
              <h2 className="flex items-center gap-2 font-heading font-semibold text-2xl leading-8">
                <span aria-hidden className={`size-2.5 rounded-full ${TAG_CLASSES[type.color].dot}`} />
                {type.name}
              </h2>
              <p className="text-sm leading-5">{type.summary}</p>
              <p className="text-muted-foreground text-sm">Livraison : {type.delivery.toLowerCase()}.</p>
            </div>
            <p className="text-muted-foreground text-xs">Exemple existant : {type.example}</p>
            <Button asChild className="mt-auto w-fit cursor-pointer">
              <Link href={`/apercu/formations/produits-digitaux/${type.slug}`}>
                Créer : {type.name.toLowerCase()}
                <ArrowRight className="size-4" strokeWidth={1.75} />
              </Link>
            </Button>
          </li>
        ))}
        <li className="flex flex-col gap-2 border-t-2 border-dashed pt-4 text-muted-foreground">
          <h2 className="font-heading font-semibold text-2xl leading-8">D'autres types</h2>
          <p className="text-sm leading-5">
            Le catalogue est ouvert : un nouveau type s'ajoute avec son constructeur, sans toucher aux autres.
          </p>
        </li>
      </ul>
    </div>
  );
}
