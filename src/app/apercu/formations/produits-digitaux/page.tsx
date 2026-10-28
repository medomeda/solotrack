import Link from "next/link";

import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { DIGITAL_PRODUCTS } from "@/mocks/digital-products";

import { KpiStrip } from "../../_components/kpi-strip";
import { StatusBadge } from "../../_components/status-badge";
import { ColorDot } from "../../_components/tag-pill";
import { SectionSwitch } from "../_components/section-switch";

export const metadata: Metadata = { title: "Produits digitaux" };

const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export default function Page() {
  const sales = DIGITAL_PRODUCTS.reduce((sum, product) => sum + product.sales90d, 0);
  const revenue = DIGITAL_PRODUCTS.reduce((sum, product) => sum + product.revenue90d, 0);
  const published = DIGITAL_PRODUCTS.filter((product) => product.status === "Publié").length;

  return (
    <div className="space-y-8">
      <SectionSwitch />
      <PageHeader
        title="Produits digitaux"
        description="Ebooks, modèles, masterclass : on les crée avec le constructeur de leur type, puis on les publie. Chaque achat est une Activité sur la fiche du contact."
        actions={
          <Button asChild className="cursor-pointer">
            <Link href="/apercu/formations/produits-digitaux/nouveau">Nouveau produit</Link>
          </Button>
        }
      />

      <KpiStrip
        items={[
          { label: "Chiffre d'affaires", value: euro.format(revenue), detail: "sur 90 jours" },
          { label: "Ventes", value: String(sales), detail: "sur 90 jours" },
          { label: "Produits publiés", value: String(published), detail: `sur ${DIGITAL_PRODUCTS.length}` },
          { label: "Panier moyen", value: euro.format(revenue / Math.max(sales, 1)), detail: "par achat" },
        ]}
      />

      <Panel title="Vos produits">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[40rem] text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground text-xs">
                <th className="pb-2 font-medium">Produit</th>
                <th className="pb-2 font-medium">Prix</th>
                <th className="pb-2 text-right font-medium">Ventes</th>
                <th className="pb-2 text-right font-medium">Chiffre d'affaires</th>
                <th className="pb-2 text-right font-medium">Conversion</th>
                <th className="pb-2 pl-6 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {DIGITAL_PRODUCTS.map((product) => (
                <tr key={product.slug} className="h-14">
                  <td className="pr-4">
                    <Link
                      href={`/apercu/formations/produits-digitaux/${product.slug}`}
                      className="flex cursor-pointer items-center gap-2 font-medium hover:underline"
                    >
                      <ColorDot color={product.color} />
                      {product.name}
                    </Link>
                    <span className="block pl-4 text-muted-foreground text-xs">{product.type}</span>
                  </td>
                  <td>{product.price}</td>
                  <td className="text-right tabular-nums">{product.sales90d || "—"}</td>
                  <td className="text-right font-medium tabular-nums">
                    {product.revenue90d ? euro.format(product.revenue90d) : "—"}
                  </td>
                  <td className="text-right tabular-nums">{product.conversion}</td>
                  <td className="pl-6">
                    <StatusBadge status={product.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
