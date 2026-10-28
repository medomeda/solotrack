import type { TagColor } from "./types";

export type ArticleCategory = "Leadership" | "Carrière" | "Management" | "Témoignages" | "Webinaires";

export type MockArticle = {
  readonly title: string;
  readonly category: ArticleCategory;
  readonly status: "Publié" | "Programmé" | "Brouillon";
  readonly date: string;
  readonly views: number;
  readonly contacts: number;
  readonly readTime: string;
};

export const CATEGORY_COLORS: Record<ArticleCategory, TagColor> = {
  Leadership: "menthe",
  Carrière: "bleu",
  Management: "ocre",
  Témoignages: "prune",
  Webinaires: "orange",
};

/** Les catégories rangent les articles ; les chiffres de la page se déduisent de `ARTICLES`. */
export const CATEGORIES: readonly {
  readonly name: ArticleCategory;
  readonly slug: string;
  readonly description: string;
}[] = [
  { name: "Leadership", slug: "leadership", description: "Se positionner, donner un cap, embarquer." },
  { name: "Carrière", slug: "carriere", description: "Recrutement, entretiens, changer de poste." },
  { name: "Management", slug: "management", description: "Piloter une équipe au quotidien." },
  { name: "Témoignages", slug: "temoignages", description: "Parcours d'élèves et de clients, avec leur accord." },
  { name: "Webinaires", slug: "webinaires", description: "Comptes rendus et replays des webinaires." },
];

export const ARTICLE_TAGS: readonly string[] = ["entretien", "équipe", "décision", "confiance"];

export const ARTICLES: readonly MockArticle[] = [
  {
    title: "Pourquoi votre équipe n'ose pas dire non",
    category: "Management",
    status: "Publié",
    date: "12 oct.",
    views: 2340,
    contacts: 41,
    readTime: "6 min",
  },
  {
    title: "Réussir son premier entretien de recrutement",
    category: "Carrière",
    status: "Publié",
    date: "28 sept.",
    views: 3180,
    contacts: 63,
    readTime: "8 min",
  },
  {
    title: "Cinq questions avant de changer de poste",
    category: "Carrière",
    status: "Publié",
    date: "14 sept.",
    views: 1890,
    contacts: 27,
    readTime: "5 min",
  },
  {
    title: "Retour sur le webinaire Talent Impact",
    category: "Leadership",
    status: "Programmé",
    date: "3 nov.",
    views: 0,
    contacts: 0,
    readTime: "4 min",
  },
  {
    title: "Le piège du manager indispensable",
    category: "Management",
    status: "Brouillon",
    date: "modifié hier",
    views: 0,
    contacts: 0,
    readTime: "7 min",
  },
];

export const EDITOR_ARTICLE = {
  title: "Le piège du manager indispensable",
  intro:
    "Vous êtes celui ou celle vers qui tout le monde se tourne. C'est flatteur, et c'est une impasse : une équipe qui ne sait pas avancer sans vous n'avance pas vraiment.",
  heading: "Trois signes que vous êtes devenu le goulot d'étranglement",
  paragraphs: [
    "Le premier signe est silencieux : les décisions attendent votre retour. Rien ne se bloque tout de suite, mais chaque jour d'absence ralentit l'ensemble.",
    "Le deuxième est plus subtil. Vos collaborateurs vous présentent des problèmes, plus jamais des solutions. Ils ont compris que vous trancheriez de toute façon.",
  ],
  form: { name: "Quiz Talent Impact", detail: "Formulaire intégré : 3 minutes, résultat par e-mail" },
};

export const SEO = {
  titleLength: 58,
  titleMax: 60,
  descriptionLength: 142,
  descriptionMax: 160,
  slug: "le-piege-du-manager-indispensable",
  keyword: "manager indispensable",
  score: 72,
  checks: [
    { label: "Le mot-clé figure dans le titre", ok: true },
    { label: "La description est renseignée (142 caractères)", ok: true },
    { label: "Un formulaire de capture est intégré", ok: true },
    { label: "Aucun lien vers un autre article", ok: false },
    { label: "Une image sur deux a un texte alternatif", ok: false },
  ],
} as const;

export const BLOG_STATS = {
  visits30d: 8420,
  newVisitors: "71 %",
  contacts30d: 131,
  conversion: "1,6 %",
} as const;

export const VISIT_WEEKS = ["4 août", "11", "18", "25", "1 sept.", "8", "15", "22", "29", "6 oct.", "13", "20 oct."];
export const VISIT_SERIES = [620, 680, 650, 790, 860, 910, 1010, 1100, 1180, 1260, 1330, 1420];

export const TRAFFIC_SOURCES: readonly { label: string; value: number; color: TagColor; detail: string }[] = [
  { label: "Recherche", value: 4120, color: "menthe", detail: "49 %" },
  { label: "Réseaux sociaux", value: 2210, color: "prune", detail: "26 %" },
  { label: "E-mails", value: 1380, color: "bleu", detail: "16 %" },
  { label: "Accès direct", value: 710, color: "ardoise", detail: "9 %" },
];
