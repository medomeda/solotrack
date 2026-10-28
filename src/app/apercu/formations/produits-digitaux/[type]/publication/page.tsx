import { DIGITAL_PUBLICATION } from "@/mocks/digital-products";

import { BuilderFooter } from "../../../../_components/builder-footer";
import { PublicationView } from "../../../../_components/publication-view";
import { ProductShell, productHref, resolveProduct } from "../_components/product-shell";

export async function generateMetadata({ params }: { params: Promise<{ type: string }> }) {
  await params;
  return { title: "Produit digital : publication" };
}

export default async function Page({ params }: { params: Promise<{ type: string }> }) {
  const { type: slug } = await params;
  const { type, product } = resolveProduct(slug);
  const isDraft = product.status === "Brouillon";
  const url = `https://boutique.blm-consulting.test/${slug}`;

  return (
    <ProductShell slug={slug} product={product} typeName={type.name} contentStep={type.contentStep}>
      <PublicationView
        status={product.status}
        note={isDraft ? "Pas encore publié : la page de vente n'est visible de personne." : DIGITAL_PUBLICATION.note}
        url={url}
        embed={`<a href="${url}" class="bouton">Acheter</a>`}
        checks={
          isDraft
            ? [
                { label: "Les fichiers sont téléversés et lisibles", ok: true },
                { label: "La page de vente a un titre et trois arguments", ok: true },
                { label: "Le prix est défini, TVA comprise", ok: true },
                { label: "Le paiement est connecté", ok: false },
                { label: "Un e-mail de livraison est rédigé", ok: false },
              ]
            : DIGITAL_PUBLICATION.checks
        }
      />
      <BuilderFooter previous={{ href: productHref(slug, "prix"), label: "Prix et accès" }} />
    </ProductShell>
  );
}
