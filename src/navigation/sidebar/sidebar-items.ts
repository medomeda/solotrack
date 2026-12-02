import {
  CalendarDays,
  GraduationCap,
  Kanban,
  LayoutDashboard,
  ListFilter,
  type LucideIcon,
  Magnet,
  Mail,
  Newspaper,
  Palette,
  Send,
  Share2,
  Tag,
  Users,
  Waypoints,
  Workflow,
} from "lucide-react";

/** `preview` : écran de maquette à données fictives ; `soon` : module pas encore dessiné. Sans badge : écran réel. */
export type NavBadge = "new" | "preview" | "soon";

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

/**
 * Navigation unique du produit : le CRM (Phase 1, écrans réels) en premier, puis les modules des phases suivantes
 * (maquettes sous `/apercu`). Voir `docs/ROADMAP.md`.
 */
export const sidebarItems: NavGroup[] = [
  {
    id: 1,
    label: "CRM",
    items: [
      {
        id: "tableau-de-bord",
        title: "Tableau de bord",
        url: "/tableau-de-bord",
        icon: LayoutDashboard,
      },
      { id: "contacts", title: "Contacts", url: "/contacts", icon: Users },
      { id: "parcours", title: "Parcours", url: "/parcours", icon: Kanban },
      { id: "segments", title: "Segments", url: "/segments", icon: ListFilter },
      { id: "attribution", title: "Attribution", url: "/attribution", icon: Waypoints },
    ],
  },
  {
    id: 2,
    label: "Modules",
    items: [
      { id: "lead-magnets", title: "Lead magnets", url: "/lead-magnets", icon: Magnet },
      { id: "emails", title: "Emails", url: "/emails", icon: Mail },
      { id: "rendez-vous", title: "Rendez-vous", url: "/apercu/rendez-vous", icon: CalendarDays, badge: "preview" },
      {
        id: "reseaux-sociaux",
        title: "Réseaux sociaux",
        url: "/apercu/reseaux-sociaux",
        icon: Share2,
        badge: "preview",
      },
      { id: "formations", title: "Formations", url: "/apercu/formations", icon: GraduationCap, badge: "preview" },
      { id: "blog", title: "Blog", url: "/apercu/blog", icon: Newspaper, badge: "preview" },
    ],
  },
  {
    id: 3,
    label: "Paramètres",
    items: [
      { id: "etapes", title: "Étapes", url: "/parametres/etapes", icon: Workflow },
      { id: "etiquettes", title: "Étiquettes", url: "/parametres/etiquettes", icon: Tag },
      { id: "profil-de-marque", title: "Profil de marque", url: "/parametres/profil-de-marque", icon: Palette },
      { id: "expediteur", title: "Expéditeur", url: "/parametres/expediteur", icon: Send },
    ],
  },
];
