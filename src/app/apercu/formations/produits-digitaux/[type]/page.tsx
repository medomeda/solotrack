import { FileText, Play, Plus } from "lucide-react";

import { Panel } from "@/components/panel";
import { DIGITAL_CONTENT, type DigitalTypeSlug } from "@/mocks/digital-products";

import { BuilderFooter } from "../../../_components/builder-footer";
import { MockButton } from "../../../_components/mock-button";
import { ProductShell, productHref, resolveProduct } from "./_components/product-shell";

export async function generateMetadata({ params }: { params: Promise<{ type: string }> }) {
  const { type } = await params;
  return { title: `Produit digital : ${resolveProduct(type).type.contentStep.toLowerCase()}` };
}

export default async function Page({ params }: { params: Promise<{ type: string }> }) {
  const { type: slug } = await params;
  const { type, product } = resolveProduct(slug);
  const content = DIGITAL_CONTENT[slug as DigitalTypeSlug];
  const Icon = slug === "masterclass" ? Play : FileText;

  return (
    <ProductShell slug={slug} product={product} typeName={type.name} contentStep={type.contentStep}>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title={content.name} description={content.note}>
          <ul className="divide-y rounded-md border bg-card">
            {content.items.map((item) => (
              <li key={item.label} className="flex items-center gap-3 px-4 py-3 text-sm">
                <Icon className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                <span className="min-w-0 flex-1 font-medium">{item.label}</span>
                <span className="shrink-0 text-muted-foreground text-xs">{item.detail}</span>
              </li>
            ))}
          </ul>
          <MockButton variant="ghost" size="sm" message="Aperçu : ouvrira le choix d'un fichier à téléverser.">
            <Plus className="size-4" strokeWidth={1.75} />
            Ajouter {slug === "masterclass" ? "un chapitre ou un support" : "un fichier"}
          </MockButton>
        </Panel>
        <Panel title="Livraison" description={type.delivery}>
          <ul className="list-disc space-y-2 pl-5 text-sm">
            {content.delivery.map((rule) => (
              <li key={rule}>{rule}</li>
            ))}
          </ul>
        </Panel>
      </div>
      <BuilderFooter next={{ href: productHref(slug, "vente"), label: "Page de vente" }} />
    </ProductShell>
  );
}
