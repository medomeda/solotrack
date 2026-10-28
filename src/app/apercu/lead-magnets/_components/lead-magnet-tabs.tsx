import { type SectionTab, SectionTabs } from "../../_components/section-tabs";

const TABS: readonly SectionTab[] = [
  { href: "/apercu/lead-magnets", label: "Vue d'ensemble", exact: true },
  { href: "/apercu/lead-magnets/quiz", label: "Quiz" },
  { href: "/apercu/lead-magnets/webinaire", label: "Webinaire" },
  { href: "/apercu/lead-magnets/challenge", label: "Challenge" },
  { href: "/apercu/lead-magnets/formulaire", label: "Formulaire" },
];

export function LeadMagnetTabs() {
  return <SectionTabs items={TABS} label="Lead magnets" />;
}
