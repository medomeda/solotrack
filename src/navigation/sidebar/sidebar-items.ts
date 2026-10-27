import { Kanban, type LucideIcon, Sparkles, Tag, Users, Workflow } from "lucide-react";

export type NavBadge = "new" | "soon";

export interface NavSubItem {
  id: string;
  title: string;
  url: string;
  icon?: LucideIcon;
  badge?: NavBadge;
  disabled?: boolean;
  newTab?: boolean;
}

interface NavItemBase {
  id: string;
  title: string;
  icon?: LucideIcon;
  badge?: NavBadge;
  disabled?: boolean;
  newTab?: boolean;
  /** Actif seulement sur l'URL exacte (une page d'accueil de section ne doit pas rester active sur ses sous-pages). */
  exact?: boolean;
}

export interface NavMainLinkItem extends NavItemBase {
  url: string;
  subItems?: never;
}

export interface NavMainParentItem extends NavItemBase {
  subItems: NavSubItem[];
}

export type NavMainItem = NavMainLinkItem | NavMainParentItem;

export interface NavGroup {
  id: number;
  label?: string;
  items: NavMainItem[];
}

export const sidebarItems: NavGroup[] = [
  {
    id: 1,
    items: [
      { id: "contacts", title: "Contacts", url: "/contacts", icon: Users },
      { id: "parcours", title: "Parcours commercial", url: "/parcours", icon: Kanban },
    ],
  },
  {
    id: 2,
    label: "Paramètres",
    items: [
      { id: "etapes", title: "Étapes", url: "/parametres/etapes", icon: Workflow },
      { id: "etiquettes", title: "Étiquettes", url: "/parametres/etiquettes", icon: Tag },
    ],
  },
  {
    id: 3,
    label: "Produit",
    items: [{ id: "apercu", title: "Aperçu des modules", url: "/apercu", icon: Sparkles, badge: "new" }],
  },
];
