import { Panel } from "@/components/panel";
import { DIGITAL_SALES } from "@/mocks/digital-products";

import { BarList } from "../../../../_components/bar-list";
import { KpiStrip } from "../../../../_components/kpi-strip";
import { ProductShell, resolveProduct } from "../_components/product-shell";

export async function generateMetadata({ params }: { params: Promise<{ type: string }> }) {
  await params;
  return { title: "Produit digital : ventes" };
}

const numberFormat = new Intl.NumberFormat("fr-FR");
const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export default async function Page({ params }: { params: Promise<{ type: string }> }) {
  const { type: slug } = await params;
  const { type, product } = resolveProduct(slug);
  const hasSales = product.sales90d > 0;

  return (
    <ProductShell slug={slug} product={product} typeName={type.name} contentStep={type.contentStep}>
      {hasSales ? (
        <>
          <KpiStrip
            items={[
              { label: "Ventes", value: numberFormat.format(product.sales90d), detail: "sur 90 jours" },
              { label: "Chiffre d'affaires", value: euro.format(product.revenue90d), detail: "sur 90 jours" },
              { label: "Conversion de la page", value: product.conversion, detail: "visiteurs devenus acheteurs" },
              {
                label: "Nouveaux contacts",
                value: String(Math.round(product.sales90d * 0.31)),
                detail: "acheteurs qui n'étaient pas dans la base",
              },
            ]}
          />
          <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
            <Panel title="Dernières ventes" description="Chaque acheteur est un contact : cliquez pour ouvrir sa fiche">
              <ul className="divide-y text-sm">
                {DIGITAL_SALES.recent.map((sale) => (
                  <li key={sale.name} className="flex items-center justify-between gap-3 py-3 first:pt-0">
                    <span>
                      <span className="block font-medium">{sale.name}</span>
                      <span className="text-muted-foreground text-xs">
                        {sale.when}
                        {sale.isNew ? " · nouveau contact" : ""}
                      </span>
                    </span>
                    <span className="tabular-nums">{product.price}</span>
                  </li>
                ))}
              </ul>
            </Panel>
            <Panel title="D'où viennent les ventes" description="Origine du dernier clic avant l'achat">
              <BarList items={DIGITAL_SALES.sources} />
            </Panel>
          </div>
        </>
      ) : (
        <Panel title="Pas encore de ventes" description="Le produit n'est pas publié">
          <p className="text-muted-foreground text-sm">
            Les ventes, les acheteurs et leur origine apparaîtront ici dès la publication.
          </p>
        </Panel>
      )}
    </ProductShell>
  );
}
