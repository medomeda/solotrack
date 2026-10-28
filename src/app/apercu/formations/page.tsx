import Link from "next/link";

import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { COURSE_STATS, PRODUCTS } from "@/mocks/courses";

import { KpiStrip } from "../_components/kpi-strip";
import { StatusBadge } from "../_components/status-badge";
import { ColorDot } from "../_components/tag-pill";
import { CourseTabs } from "./_components/course-tabs";
import { SectionSwitch } from "./_components/section-switch";

export const metadata: Metadata = { title: "Formations" };

const numberFormat = new Intl.NumberFormat("fr-FR");
const euro = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 });

export default function Page() {
  return (
    <div className="space-y-8">
      <SectionSwitch />
      <PageHeader
        title="Formations"
        description="Vos formations. Un achat passe le contact en Élève et s'inscrit dans son historique. Les produits digitaux ont leur propre section."
        actions={
          <Button asChild className="cursor-pointer">
            <Link href="/apercu/formations/nouvelle">Nouvelle formation</Link>
          </Button>
        }
      />
      <CourseTabs />

      <KpiStrip
        items={[
          { label: "Chiffre d'affaires", value: euro.format(COURSE_STATS.revenue90d), detail: "sur 90 jours" },
          {
            label: "Élèves actifs",
            value: String(COURSE_STATS.activeLearners),
            detail: "ont ouvert une leçon ce mois-ci",
          },
          { label: "Progression moyenne", value: `${COURSE_STATS.completion} %`, detail: "toutes formations" },
          { label: "Contact vers achat", value: COURSE_STATS.conversion, detail: "sur 90 jours" },
        ]}
      />

      <Panel title="Vos formations" description="Ce que vous enseignez, et comment on y accède">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[46rem] text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground text-xs">
                <th className="pb-2 font-medium">Formation</th>
                <th className="pb-2 font-medium">Accès</th>
                <th className="pb-2 text-right font-medium">Élèves</th>
                <th className="pb-2 text-right font-medium">Chiffre d'affaires</th>
                <th className="pb-2 pl-6 font-medium">Progression</th>
                <th className="pb-2 font-medium">Statut</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {PRODUCTS.map((product) => (
                <tr key={product.name} className="h-14">
                  <td className="pr-4">
                    <Link
                      href="/apercu/formations/constructeur"
                      className="flex cursor-pointer items-center gap-2 font-medium hover:underline"
                    >
                      <ColorDot color={product.color} />
                      {product.name}
                    </Link>
                    <span className="block pl-4 text-muted-foreground text-xs">{product.kind}</span>
                  </td>
                  <td>
                    {product.price}
                    <span className="block text-muted-foreground text-xs">{product.access}</span>
                  </td>
                  <td className="text-right tabular-nums">{numberFormat.format(product.learners)}</td>
                  <td className="text-right font-medium tabular-nums">{euro.format(product.revenue90d)}</td>
                  <td className="pl-6">
                    {product.completion === null ? (
                      <span className="text-muted-foreground">—</span>
                    ) : (
                      <span className="flex items-center gap-2">
                        <span
                          className="h-1.5 w-20 overflow-hidden rounded-full bg-muted"
                          role="progressbar"
                          aria-valuenow={product.completion}
                          aria-valuemin={0}
                          aria-valuemax={100}
                          aria-label={`Progression moyenne : ${product.name}`}
                        >
                          <span
                            className="block h-full rounded-full bg-primary"
                            style={{ width: `${product.completion}%` }}
                          />
                        </span>
                        <span className="tabular-nums">{product.completion} %</span>
                      </span>
                    )}
                  </td>
                  <td>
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
