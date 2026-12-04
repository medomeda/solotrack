import { type SectionTab, SectionTabs } from "@/components/section-tabs";

/** Onglets des pages principales du module Emails (pas sur les pages de détail, qui gardent leur retour vers leur liste). */
const TABS: readonly SectionTab[] = [
  { href: "/emails", label: "Vue d'ensemble", exact: true },
  { href: "/emails/sequences", label: "Séquences" },
  { href: "/emails/campagnes", label: "Campagnes" },
  { href: "/emails/modeles", label: "Modèles" },
  { href: "/emails/consentement", label: "Consentement" },
];

export function EmailTabs() {
  return <SectionTabs items={TABS} label="Emails" />;
}
