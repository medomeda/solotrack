import { type SectionTab, SectionTabs } from "../../_components/section-tabs";

const TABS: readonly SectionTab[] = [
  { href: "/apercu/rendez-vous", label: "Agenda", exact: true },
  { href: "/apercu/rendez-vous/disponibilites", label: "Disponibilités" },
  { href: "/apercu/rendez-vous/reservation", label: "Page de réservation" },
];

export function RdvTabs() {
  return <SectionTabs items={TABS} label="Rendez-vous" />;
}
