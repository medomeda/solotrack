import type { TagColor } from "./types";

export type Network = "LinkedIn" | "Instagram" | "Facebook";

export const NETWORK_COLORS: Record<Network, TagColor> = {
  LinkedIn: "bleu",
  Instagram: "prune",
  Facebook: "ardoise",
};

export type PostStatus = "Publié" | "Programmé" | "Brouillon";

export type MockPost = {
  /** Jours depuis le lundi 26 octobre (0 = lundi 26, 1 = aujourd'hui). */
  readonly offset: number;
  readonly time: string;
  readonly network: Network;
  readonly title: string;
  readonly status: PostStatus;
};

export const POSTS: readonly MockPost[] = [
  {
    offset: 0,
    time: "8 h 30",
    network: "LinkedIn",
    title: "3 signes que votre équipe attend un cap",
    status: "Publié",
  },
  {
    offset: 1,
    time: "12 h 00",
    network: "Instagram",
    title: "Carrousel : le quiz Talent Impact",
    status: "Programmé",
  },
  {
    offset: 2,
    time: "8 h 30",
    network: "LinkedIn",
    title: "Témoignage : de l'hésitation au projet",
    status: "Programmé",
  },
  { offset: 3, time: "18 h 00", network: "Facebook", title: "Extrait du replay : 2 minutes", status: "Programmé" },
  { offset: 4, time: "8 h 30", network: "LinkedIn", title: "Le piège du manager indispensable", status: "Programmé" },
  { offset: 4, time: "12 h 00", network: "Instagram", title: "Citation de la semaine", status: "Brouillon" },
  { offset: 7, time: "8 h 30", network: "LinkedIn", title: "Étude de cas : cadrer une équipe", status: "Brouillon" },
  {
    offset: 8,
    time: "12 h 00",
    network: "Instagram",
    title: "Coulisses d'une séance de coaching",
    status: "Brouillon",
  },
  { offset: 9, time: "18 h 00", network: "Facebook", title: "Annonce du prochain webinaire", status: "Brouillon" },
  { offset: 11, time: "8 h 30", network: "LinkedIn", title: "Pourquoi on ne dit jamais non", status: "Brouillon" },
  { offset: 14, time: "8 h 30", network: "LinkedIn", title: "Retour sur le webinaire", status: "Brouillon" },
  {
    offset: 16,
    time: "12 h 00",
    network: "Instagram",
    title: "Carrousel : 5 questions de recrutement",
    status: "Brouillon",
  },
  { offset: 21, time: "8 h 30", network: "LinkedIn", title: "Bilan du mois et prochain cap", status: "Brouillon" },
];

/** Libellé court d'un jour à partir du lundi 26 octobre 2026. */
export function dayNumber(offset: number): number {
  const day = 26 + offset;
  if (day <= 31) return day;
  return day - 31;
}

export const SOCIAL_STATS = {
  scheduled: POSTS.filter((post) => post.status === "Programmé").length,
  reach30d: 38400,
  engagementRate: "4,6 %",
  contacts30d: 61,
} as const;

export const REACH_WEEKS = ["4 août", "11", "18", "25", "1 sept.", "8", "15", "22", "29", "6 oct.", "13", "20 oct."];
/** Portée par semaine, en milliers. */
export const REACH_SERIES = [4.1, 4.4, 4, 5.2, 5.9, 5.5, 6.4, 7.1, 6.8, 7.6, 8.2, 8.9];
export const ENGAGEMENT_SERIES = [2.8, 3.1, 3, 3.4, 3.9, 3.7, 4.1, 4.3, 4.2, 4.5, 4.4, 4.6];

export const CONTACTS_BY_NETWORK_SERIES = ["LinkedIn", "Instagram", "Facebook"] as const;
export const CONTACTS_BY_NETWORK_COLORS: readonly TagColor[] = ["bleu", "prune", "ardoise"];
export const CONTACTS_BY_NETWORK_WEEKS: readonly { week: string; values: readonly number[] }[] = [
  { week: "1 sept.", values: [5, 2, 1] },
  { week: "8", values: [6, 3, 1] },
  { week: "15", values: [7, 3, 2] },
  { week: "22", values: [8, 4, 2] },
  { week: "29", values: [8, 4, 1] },
  { week: "6 oct.", values: [10, 5, 2] },
  { week: "13", values: [11, 6, 2] },
  { week: "20 oct.", values: [12, 6, 3] },
];

export const SOCIAL_FUNNEL = [
  { label: "Impressions", value: 84200 },
  { label: "Clics sur le lien", value: 2310 },
  { label: "Visites de la page", value: 1980 },
  { label: "Contacts créés", value: 242 },
  { label: "Rendez-vous pris", value: 31 },
] as const;

export const TOP_POSTS: readonly {
  readonly title: string;
  readonly network: Network;
  readonly date: string;
  readonly reach: number;
  readonly clicks: number;
  readonly contacts: number;
  readonly link: string;
}[] = [
  {
    title: "Le quiz Talent Impact : 3 minutes pour se situer",
    network: "LinkedIn",
    date: "13 oct.",
    reach: 9400,
    clicks: 412,
    contacts: 58,
    link: "utm_campaign=quiz-octobre",
  },
  {
    title: "Témoignage : de l'hésitation au projet",
    network: "LinkedIn",
    date: "6 oct.",
    reach: 7100,
    clicks: 233,
    contacts: 34,
    link: "utm_campaign=temoignage-fatou",
  },
  {
    title: "Carrousel : 5 erreurs de premier entretien",
    network: "Instagram",
    date: "9 oct.",
    reach: 6200,
    clicks: 148,
    contacts: 19,
    link: "utm_campaign=carrousel-entretien",
  },
  {
    title: "Replay du webinaire en 2 minutes",
    network: "Facebook",
    date: "20 oct.",
    reach: 3800,
    clicks: 97,
    contacts: 12,
    link: "utm_campaign=replay-webinaire",
  },
];

export type LibraryKind = "Modèle de texte" | "Visuel" | "Vidéo" | "Lot de hashtags";

export const LIBRARY: readonly {
  readonly name: string;
  readonly kind: LibraryKind;
  readonly uses: number;
  readonly color: TagColor;
  readonly detail: string;
}[] = [
  {
    name: "Trame : témoignage client",
    kind: "Modèle de texte",
    uses: 9,
    color: "bleu",
    detail: "Accroche, avant, déclic, après",
  },
  { name: "Gabarit carrousel Talent Impact", kind: "Visuel", uses: 6, color: "prune", detail: "8 pages, 1080 × 1350" },
  {
    name: "Extrait du webinaire, 2 minutes",
    kind: "Vidéo",
    uses: 3,
    color: "ocre",
    detail: "Sous-titré, format vertical",
  },
  {
    name: "Lot : #coaching #leadership",
    kind: "Lot de hashtags",
    uses: 14,
    color: "olive",
    detail: "12 hashtags, mis à jour en octobre",
  },
  { name: "Citation sur fond terre cuite", kind: "Visuel", uses: 11, color: "orange", detail: "Carré, 1080 × 1080" },
  {
    name: "Trame : étude de cas",
    kind: "Modèle de texte",
    uses: 4,
    color: "bleu",
    detail: "Contexte, décision, résultat",
  },
  { name: "Portrait de Medo, 2026", kind: "Visuel", uses: 17, color: "menthe", detail: "Fond clair, deux cadrages" },
  {
    name: "Signature : lien du quiz",
    kind: "Modèle de texte",
    uses: 21,
    color: "ardoise",
    detail: "Lien tracké déjà préparé",
  },
];
