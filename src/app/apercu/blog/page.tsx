import Link from "next/link";

import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { ARTICLES, BLOG_STATS, CATEGORY_COLORS } from "@/mocks/blog";

import { KpiStrip } from "../_components/kpi-strip";
import { MockButton } from "../_components/mock-button";
import { StatusBadge } from "../_components/status-badge";
import { ColorDot } from "../_components/tag-pill";
import { BlogTabs } from "./_components/blog-tabs";

export const metadata: Metadata = { title: "Blog" };

const numberFormat = new Intl.NumberFormat("fr-FR");

export default function Page() {
  return (
    <div className="space-y-8">
      <PageHeader
        title="Blog"
        description="Des articles qui attirent du trafic et captent des contacts, avec le même formulaire que partout ailleurs."
        actions={<MockButton message="Aperçu : ouvrira l'éditeur sur un article vide.">Nouvel article</MockButton>}
      />
      <BlogTabs />

      <KpiStrip
        items={[
          { label: "Visites", value: numberFormat.format(BLOG_STATS.visits30d), detail: "sur 30 jours" },
          { label: "Nouveaux visiteurs", value: BLOG_STATS.newVisitors, detail: "n'étaient jamais venus" },
          {
            label: "Contacts captés",
            value: String(BLOG_STATS.contacts30d),
            detail: "par les formulaires des articles",
          },
          { label: "Visite vers contact", value: BLOG_STATS.conversion, detail: "sur 30 jours" },
        ]}
      />

      <Panel title="Vos articles">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground text-xs">
                <th className="pb-2 font-medium">Titre</th>
                <th className="pb-2 font-medium">Statut</th>
                <th className="pb-2 text-right font-medium">Visites</th>
                <th className="pb-2 text-right font-medium">Contacts</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {ARTICLES.map((article) => (
                <tr key={article.title} className="h-16">
                  <td className="pr-4">
                    <Link href="/apercu/blog/editeur" className="block cursor-pointer font-medium hover:underline">
                      {article.title}
                    </Link>
                    <span className="flex items-center gap-1.5 text-muted-foreground text-xs">
                      <ColorDot color={CATEGORY_COLORS[article.category]} />
                      {article.category} · {article.readTime} de lecture
                    </span>
                  </td>
                  <td>
                    <StatusBadge status={article.status} />
                    <span className="block pt-0.5 text-muted-foreground text-xs">{article.date}</span>
                  </td>
                  <td className="text-right tabular-nums">
                    {article.views > 0 ? numberFormat.format(article.views) : "—"}
                  </td>
                  <td className="text-right font-medium tabular-nums">
                    {article.contacts > 0 ? article.contacts : "—"}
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
