import type { Metadata } from "next";

import { PageHeader } from "@/components/page-header";
import { Panel } from "@/components/panel";
import { ARTICLE_TAGS, ARTICLES, CATEGORIES, CATEGORY_COLORS } from "@/mocks/blog";

import { MockButton } from "../../_components/mock-button";
import { ColorDot, TagPill } from "../../_components/tag-pill";
import { BlogTabs } from "../_components/blog-tabs";

export const metadata: Metadata = { title: "Catégories du blog" };

const numberFormat = new Intl.NumberFormat("fr-FR");

export default function Page() {
  const rows = CATEGORIES.map((category) => {
    const articles = ARTICLES.filter((article) => article.category === category.name);
    return {
      ...category,
      count: articles.length,
      views: articles.reduce((sum, article) => sum + article.views, 0),
      contacts: articles.reduce((sum, article) => sum + article.contacts, 0),
    };
  });

  return (
    <div className="space-y-8">
      <PageHeader
        title="Catégories"
        description="Rangez vos articles par thème. Chaque catégorie a sa page sur le blog et ses propres chiffres."
        actions={<MockButton message="Aperçu : ouvrira la création d'une catégorie.">Nouvelle catégorie</MockButton>}
      />
      <BlogTabs />

      <Panel title="Vos catégories" description="Un article appartient à une seule catégorie">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[44rem] text-sm">
            <thead>
              <tr className="border-b text-left text-muted-foreground text-xs">
                <th className="pb-2 font-medium">Catégorie</th>
                <th className="pb-2 text-right font-medium">Articles</th>
                <th className="pb-2 text-right font-medium">Visites</th>
                <th className="pb-2 text-right font-medium">Contacts captés</th>
                <th className="pb-2" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {rows.map((row) => (
                <tr key={row.slug} className="h-16">
                  <td className="pr-4">
                    <span className="flex items-center gap-2 font-medium">
                      <ColorDot color={CATEGORY_COLORS[row.name]} />
                      {row.name}
                    </span>
                    <span className="block pl-4 text-muted-foreground text-xs">
                      /blog/{row.slug} · {row.description}
                    </span>
                  </td>
                  <td className="text-right tabular-nums">{row.count}</td>
                  <td className="text-right tabular-nums">{row.views > 0 ? numberFormat.format(row.views) : "—"}</td>
                  <td className="text-right font-medium tabular-nums">{row.contacts > 0 ? row.contacts : "—"}</td>
                  <td className="pl-4 text-right">
                    <MockButton
                      variant="ghost"
                      size="sm"
                      message={`Aperçu : ouvrira la modification de la catégorie « ${row.name} ».`}
                    >
                      Modifier
                    </MockButton>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Panel>

      <Panel title="Mots-clés" description="Plus libres que les catégories : un article peut en porter plusieurs">
        <ul className="flex flex-wrap gap-2">
          {ARTICLE_TAGS.map((tag) => (
            <li key={tag}>
              <TagPill color="ardoise" label={tag} />
            </li>
          ))}
        </ul>
      </Panel>
    </div>
  );
}
