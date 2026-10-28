import { type SectionTab, SectionTabs } from "../../_components/section-tabs";

/** Onglets de la section Formations : les produits digitaux ont leur propre section. */
const TABS: readonly SectionTab[] = [
  { href: "/apercu/formations", label: "Mes formations", exact: true },
  { href: "/apercu/formations/apprenants", label: "Apprenants" },
  { href: "/apercu/formations/espace-apprenant", label: "Espace apprenant" },
];

export function CourseTabs() {
  return <SectionTabs items={TABS} label="Formations" />;
}
