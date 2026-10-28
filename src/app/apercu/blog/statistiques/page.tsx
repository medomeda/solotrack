import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { ARTICLES, TRAFFIC_SOURCES, VISIT_SERIES, VISIT_WEEKS } from "@/mocks/blog";

import { BarList } from "../../_components/bar-list";
import { LineChart } from "../../_components/line-chart";
import { BlogTabs } from "../_components/blog-tabs";

export const metadata: Metadata = { title: "Statistiques du blog" };

const numberFormat = new Intl.NumberFormat("fr-FR");

export default function Page() {
  const published = [...ARTICLES].filter((article) => article.contacts > 0).sort((a, b) => b.contacts - a.contacts);
  return (
    <div className="space-y-8">
      <PageHeader
        title="Statistiques du blog"
        description="D'où viennent les lecteurs, et quels articles les transforment en contacts."
      />
      <BlogTabs />

      <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Panel title="Visites par semaine" description="12 dernières semaines">
          <LineChart
            labels={VISIT_WEEKS}
            max={1500}
            unit=""
            ariaLabel="Visites hebdomadaires du blog sur 12 semaines"
            series={[
              {
                name: "Visites",
                values: VISIT_SERIES,
                strokeClass: "stroke-primary",
                dotClass: "fill-primary",
                legendClass: "bg-primary",
              },
            ]}
          />
        </Panel>
        <Panel title="Sources du trafic" description="30 derniers jours">
          <BarList items={TRAFFIC_SOURCES} />
        </Panel>
      </div>

      <Panel title="Articles qui amènent des contacts" description="Classés par contacts captés">
        <ul className="divide-y">
          {published.map((article) => (
            <li
              key={article.title}
              className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-6 py-3 first:pt-0 text-sm"
            >
              <span className="font-medium">{article.title}</span>
              <span className="text-right tabular-nums">
                {numberFormat.format(article.views)}
                <span className="block text-muted-foreground text-xs">visites</span>
              </span>
              <span className="w-20 text-right font-medium tabular-nums">
                {article.contacts}
                <span className="block font-normal text-muted-foreground text-xs">
                  {((article.contacts / article.views) * 100).toFixed(1).replace(".", ",")} %
                </span>
              </span>
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
