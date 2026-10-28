import { Panel } from "@/components/panel";
import { DIGITAL_PRICING, DIGITAL_SALES_PAGE, type DigitalTypeSlug } from "@/mocks/digital-products";

import { BuilderFooter } from "../../../../_components/builder-footer";
import { ProductShell, productHref, resolveProduct } from "../_components/product-shell";

export async function generateMetadata({ params }: { params: Promise<{ type: string }> }) {
  await params;
  return { title: "Produit digital : prix et accès" };
}

export default async function Page({ params }: { params: Promise<{ type: string }> }) {
  const { type: slug } = await params;
  const { type, product } = resolveProduct(slug);
  const price = DIGITAL_SALES_PAGE[slug as DigitalTypeSlug].price;
  const rows = [
    { label: "Prix", value: `${price}, ${DIGITAL_PRICING.vat.toLowerCase()}` },
    { label: "Paiement", value: DIGITAL_PRICING.payment },
    { label: "Accès", value: type.delivery },
    { label: "Code promotionnel", value: "Aucun" },
  ];

  return (
    <ProductShell slug={slug} product={product} typeName={type.name} contentStep={type.contentStep}>
      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
        <Panel title="Prix et accès" description="Un paiement unique, sans abonnement">
          <dl className="divide-y text-sm">
            {rows.map((row) => (
              <div key={row.label} className="flex items-baseline justify-between gap-4 py-2.5 first:pt-0">
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd className="text-right font-medium">{row.value}</dd>
              </div>
            ))}
          </dl>
        </Panel>
        <Panel title="À l'achat" description="Le contrat commun : l'acheteur est un contact comme les autres">
          <ol className="list-decimal space-y-2 pl-5 text-sm">
            {DIGITAL_PRICING.effects.map((effect) => (
              <li key={effect}>{effect}</li>
            ))}
          </ol>
        </Panel>
      </div>
      <BuilderFooter
        previous={{ href: productHref(slug, "vente"), label: "Page de vente" }}
        next={{ href: productHref(slug, "publication"), label: "Publication" }}
      />
    </ProductShell>
  );
}
