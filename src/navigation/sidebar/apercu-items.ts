import {
  CalendarDays,
  GraduationCap,
  Kanban,
  LayoutDashboard,
  ListFilter,
  Magnet,
  Mail,
  Newspaper,
  Share2,
  Users,
  Waypoints,
} from "lucide-react";

import type { NavGroup } from "./sidebar-items";

/** Navigation de l'aperçu du produit : les 7 phases de `docs/ROADMAP.md`. */
export const apercuItems: NavGroup[] = [
  {
    id: 1,
    label: "Vue d'ensemble",
    items: [
      { id: "tableau-de-bord", title: "Tableau de bord", url: "/apercu", icon: LayoutDashboard, exact: true },
      { id: "segments", title: "Segments", url: "/apercu/segments", icon: ListFilter },
      { id: "attribution", title: "Attribution", url: "/apercu/attribution", icon: Waypoints },
    ],
  },
  {
    id: 2,
    label: "Modules à venir",
    items: [
      { id: "lead-magnets", title: "Lead magnets", url: "/apercu/lead-magnets", icon: Magnet, badge: "soon" },
      { id: "emails", title: "Emails", url: "/apercu/emails", icon: Mail, badge: "soon" },
      { id: "rendez-vous", title: "Rendez-vous", url: "/apercu/rendez-vous", icon: CalendarDays, badge: "soon" },
      { id: "reseaux-sociaux", title: "Réseaux sociaux", url: "/apercu/reseaux-sociaux", icon: Share2, badge: "soon" },
      { id: "formations", title: "Formations", url: "/apercu/formations", icon: GraduationCap, badge: "soon" },
      { id: "blog", title: "Blog", url: "/apercu/blog", icon: Newspaper, badge: "soon" },
    ],
  },
  {
    id: 3,
    label: "Application",
    items: [
      { id: "contacts", title: "Contacts", url: "/contacts", icon: Users },
      { id: "parcours", title: "Parcours commercial", url: "/parcours", icon: Kanban },
    ],
  },
];
