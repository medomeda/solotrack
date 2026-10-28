import type { ReactNode } from "react";

import { notFound } from "next/navigation";

import { DIGITAL_PRODUCTS, DIGITAL_TYPES, type MockDigitalProduct } from "@/mocks/digital-products";

import { BuilderShell } from "../../../../_components/builder-shell";
import { MockButton } from "../../../../_components/mock-button";
import { StatusBadge } from "../../../../_components/status-badge";

const BASE = "/apercu/formations/produits-digitaux";

/** Retrouve le type et le produit d'exemple à partir de l'adresse ; 404 si le type n'existe pas. */
export function resolveProduct(slug: string) {
  const type = DIGITAL_TYPES.find((item) => item.slug === slug);
  const product = DIGITAL_PRODUCTS.find((item) => item.slug === slug);
  if (!type || !product) notFound();
  return { type, product };
}

export function productSteps(slug: string, contentStep: string) {
  return [
    { href: `${BASE}/${slug}`, label: contentStep },
    { href: `${BASE}/${slug}/vente`, label: "Page de vente" },
    { href: `${BASE}/${slug}/prix`, label: "Prix et accès" },
    { href: `${BASE}/${slug}/publication`, label: "Publication" },
  ] as const;
}

export function productHref(slug: string, step?: "vente" | "prix" | "publication" | "ventes") {
  return step ? `${BASE}/${slug}/${step}` : `${BASE}/${slug}`;
}

/** Constructeur d'un produit digital : même en-tête et mêmes étapes sur tous ses écrans. */
export function ProductShell({
  slug,
  product,
  typeName,
  contentStep,
  children,
}: {
  slug: string;
  product: MockDigitalProduct;
  typeName: string;
  contentStep: string;
  children: ReactNode;
}) {
  return (
    <BuilderShell
      title={product.name}
      typeLabel={typeName}
      back={{ href: BASE, label: "Produits digitaux" }}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <StatusBadge status={product.status} />
          <span>{product.price}, paiement unique</span>
        </span>
      }
      actions={
        <MockButton variant="outline" message="Aperçu : ouvrira la page de vente telle que la voit un visiteur.">
          Voir la page de vente
        </MockButton>
      }
      steps={productSteps(slug, contentStep)}
      statsHref={productHref(slug, "ventes")}
    >
      {children}
    </BuilderShell>
  );
}
