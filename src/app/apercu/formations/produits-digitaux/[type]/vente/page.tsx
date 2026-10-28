import { Check } from "lucide-react";

import { Panel } from "@/components/panel";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { DIGITAL_SALES_PAGE, type DigitalTypeSlug } from "@/mocks/digital-products";

import { BrowserFrame } from "../../../../_components/browser-frame";
import { BuilderFooter } from "../../../../_components/builder-footer";
import { MockButton } from "../../../../_components/mock-button";
import { ProductShell, productHref, resolveProduct } from "../_components/product-shell";

export async function generateMetadata({ params }: { params: Promise<{ type: string }> }) {
  await params;
  return { title: "Produit digital : page de vente" };
}

export default async function Page({ params }: { params: Promise<{ type: string }> }) {
  const { type: slug } = await params;
  const { type, product } = resolveProduct(slug);
  const sale = DIGITAL_SALES_PAGE[slug as DigitalTypeSlug];

  return (
    <ProductShell slug={slug} product={product} typeName={type.name} contentStep={type.contentStep}>
      <div className="grid gap-10 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Panel title="La page" description="Un titre, une promesse, trois arguments">
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="sale-headline">Titre</Label>
              <Input id="sale-headline" readOnly value={sale.headline} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="sale-promise">Promesse</Label>
              <Input id="sale-promise" readOnly value={sale.promise} />
            </div>
            <fieldset className="space-y-1.5">
              <legend className="mb-1.5 font-medium text-sm">Arguments</legend>
              {sale.bullets.map((bullet, index) => (
                <Input key={bullet} readOnly value={bullet} aria-label={`Argument ${index + 1}`} />
              ))}
            </fieldset>
          </div>
        </Panel>

        <Panel title="Aperçu" description="Tel que le voit un visiteur">
          <BrowserFrame url={`boutique.blm-consulting.test/${slug}`}>
            <div className="mx-auto max-w-md space-y-5 text-center">
              <h2 className="font-heading font-semibold text-3xl leading-9">{sale.headline}</h2>
              <p className="text-muted-foreground">{sale.promise}</p>
              <ul className="space-y-2 text-left text-sm">
                {sale.bullets.map((bullet) => (
                  <li key={bullet} className="flex items-start gap-2">
                    <Check className="mt-0.5 size-4 shrink-0 text-primary" strokeWidth={2} aria-hidden />
                    {bullet}
                  </li>
                ))}
              </ul>
              <MockButton className="w-full" message="Aperçu : ouvrira le paiement sécurisé.">
                Acheter, {sale.price}
              </MockButton>
              <p className="text-muted-foreground text-xs">Paiement sécurisé · livraison immédiate par e-mail</p>
            </div>
          </BrowserFrame>
        </Panel>
      </div>
      <BuilderFooter
        previous={{ href: productHref(slug), label: type.contentStep }}
        next={{ href: productHref(slug, "prix"), label: "Prix et accès" }}
      />
    </ProductShell>
  );
}
