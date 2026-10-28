import { type SectionTab, SectionTabs } from "../../_components/section-tabs";

const TABS: readonly SectionTab[] = [
  { href: "/apercu/blog", label: "Articles", exact: true },
  { href: "/apercu/blog/categories", label: "Catégories" },
  { href: "/apercu/blog/editeur", label: "Éditeur" },
  { href: "/apercu/blog/statistiques", label: "Statistiques" },
];

export function BlogTabs() {
  return <SectionTabs items={TABS} label="Blog" />;
}
