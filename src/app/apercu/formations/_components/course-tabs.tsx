import { type SectionTab, SectionTabs } from "../../_components/section-tabs";

const TABS: readonly SectionTab[] = [
  { href: "/apercu/formations", label: "Catalogue", exact: true },
  { href: "/apercu/formations/constructeur", label: "Constructeur" },
  { href: "/apercu/formations/apprenants", label: "Apprenants" },
  { href: "/apercu/formations/espace-apprenant", label: "Espace apprenant" },
];

export function CourseTabs() {
  return <SectionTabs items={TABS} label="Formations" />;
}
