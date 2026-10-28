import { type SectionTab, SectionTabs } from "../../_components/section-tabs";

const TABS: readonly SectionTab[] = [
  { href: "/apercu/emails", label: "Vue d'ensemble", exact: true },
  { href: "/apercu/emails/sequences", label: "Séquences" },
  { href: "/apercu/emails/campagnes", label: "Campagnes" },
  { href: "/apercu/emails/modeles", label: "Modèles" },
];

export function EmailTabs() {
  return <SectionTabs items={TABS} label="Emails" />;
}
