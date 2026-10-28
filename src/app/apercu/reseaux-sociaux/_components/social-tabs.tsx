import { type SectionTab, SectionTabs } from "../../_components/section-tabs";

const TABS: readonly SectionTab[] = [
  { href: "/apercu/reseaux-sociaux", label: "Calendrier", exact: true },
  { href: "/apercu/reseaux-sociaux/bibliotheque", label: "Bibliothèque" },
  { href: "/apercu/reseaux-sociaux/statistiques", label: "Statistiques" },
];

export function SocialTabs() {
  return <SectionTabs items={TABS} label="Réseaux sociaux" />;
}
