import type { TagColor } from "./types";

export type DigitalTypeSlug = "ebook" | "modeles" | "masterclass";

/**
 * Types de produit digital (ROADMAP 6.3). Chacun a son constructeur, puis se publie.
 * Le catalogue est ouvert : d'autres types viendront s'ajouter ici.
 */
export const DIGITAL_TYPES: readonly {
  readonly slug: DigitalTypeSlug;
  readonly name: string;
  readonly color: TagColor;
  readonly summary: string;
  readonly delivery: string;
  readonly contentStep: string;
  readonly example: string;
}[] = [
  {
    slug: "ebook",
    name: "Ebook",
    color: "prune",
    summary: "Un guide à lire ou à imprimer, livré en PDF.",
    delivery: "Téléchargement par lien personnel",
    contentStep: "Fichier",
    example: "Le carnet du leader",
  },
  {
    slug: "modeles",
    name: "Pack de modèles",
    color: "ocre",
    summary: "Des documents prêts à remplir : fiches, grilles, trames.",
    delivery: "Téléchargement par lien personnel",
    contentStep: "Fichiers",
    example: "Pack recrutement : fiche de poste et grille d'entretien",
  },
  {
    slug: "masterclass",
    name: "Masterclass",
    color: "menthe",
    summary: "Une session vidéo à regarder à son rythme, avec ses supports.",
    delivery: "Accès en ligne, durée limitée ou illimitée",
    contentStep: "Vidéo",
    example: "Le cap en 90 minutes",
  },
];

export type MockDigitalProduct = {
  readonly slug: DigitalTypeSlug;
  readonly name: string;
  readonly type: string;
  readonly price: string;
  readonly sales90d: number;
  readonly revenue90d: number;
  readonly conversion: string;
  readonly status: "Publié" | "Brouillon";
  readonly color: TagColor;
};

export const DIGITAL_PRODUCTS: readonly MockDigitalProduct[] = [
  {
    slug: "masterclass",
    name: "Masterclass : le cap en 90 minutes",
    type: "Masterclass",
    price: "89 €",
    sales90d: 76,
    revenue90d: 6764,
    conversion: "4,1 %",
    status: "Publié",
    color: "menthe",
  },
  {
    slug: "ebook",
    name: "Le carnet du leader",
    type: "Ebook",
    price: "19 €",
    sales90d: 153,
    revenue90d: 2907,
    conversion: "6,3 %",
    status: "Publié",
    color: "prune",
  },
  {
    slug: "modeles",
    name: "Pack recrutement : fiche de poste et grille d'entretien",
    type: "Pack de modèles",
    price: "29 €",
    sales90d: 0,
    revenue90d: 0,
    conversion: "—",
    status: "Brouillon",
    color: "ocre",
  },
];

/** Contenu de l'étape 1 selon le type : ce que l'on livre à la personne après l'achat. */
export const DIGITAL_CONTENT: Record<
  DigitalTypeSlug,
  {
    readonly title: string;
    readonly name: string;
    readonly note: string;
    readonly items: readonly { readonly label: string; readonly detail: string }[];
    readonly delivery: readonly string[];
  }
> = {
  ebook: {
    title: "Le carnet du leader",
    name: "Fichier",
    note: "Un seul fichier PDF. Les 8 premières pages peuvent être offertes en aperçu.",
    items: [{ label: "carnet-du-leader.pdf", detail: "PDF · 62 pages · 4,2 Mo" }],
    delivery: [
      "Lien de téléchargement personnel, valable 7 jours",
      "5 téléchargements maximum par achat",
      "Le nom de l'acheteur est inscrit en pied de page",
    ],
  },
  modeles: {
    title: "Pack recrutement : fiche de poste et grille d'entretien",
    name: "Fichiers",
    note: "Plusieurs fichiers livrés ensemble. Les acheteurs reçoivent les mises à jour gratuitement.",
    items: [
      { label: "fiche-de-poste.docx", detail: "Word · 2 pages" },
      { label: "grille-d-entretien.xlsx", detail: "Excel · 3 onglets" },
      { label: "trame-de-restitution.docx", detail: "Word · 4 pages" },
      { label: "mode-d-emploi.pdf", detail: "PDF · 6 pages" },
    ],
    delivery: [
      "Lien de téléchargement personnel, valable 7 jours",
      "Tous les fichiers dans une seule archive",
      "Nouvelle version : l'acheteur est prévenu par e-mail",
    ],
  },
  masterclass: {
    title: "Le cap en 90 minutes",
    name: "Vidéo",
    note: "Une vidéo découpée en chapitres, avec ses supports à télécharger.",
    items: [
      { label: "1. Pourquoi un cap change tout", detail: "Vidéo · 14 min" },
      { label: "2. Les trois questions du cap", detail: "Vidéo · 28 min" },
      { label: "3. Écrire sa phrase de cap", detail: "Vidéo · 31 min" },
      { label: "4. Tenir le cap sous pression", detail: "Vidéo · 17 min" },
      { label: "Fiche de travail.pdf", detail: "Support · 1,1 Mo" },
    ],
    delivery: [
      "Accès dans l'espace apprenant, sans création de compte séparée",
      "Lecture illimitée pendant 12 mois",
      "Reprise là où l'acheteur s'est arrêté",
    ],
  },
};

export const DIGITAL_SALES_PAGE: Record<
  DigitalTypeSlug,
  { readonly headline: string; readonly promise: string; readonly bullets: readonly string[]; readonly price: string }
> = {
  ebook: {
    headline: "Le carnet du leader",
    promise: "Chaque semaine, une page pour clarifier une décision et la tenir.",
    bullets: [
      "62 pages à lire ou à imprimer",
      "Exercices à remplir à la main",
      "Écrit à partir de 200 accompagnements",
    ],
    price: "19 €",
  },
  modeles: {
    headline: "Recruter sans improviser",
    promise: "Quatre documents prêts à remplir pour mener un entretien du début à la restitution.",
    bullets: [
      "Fiche de poste en 15 minutes",
      "Grille d'entretien comparable d'un candidat à l'autre",
      "Trame de restitution",
    ],
    price: "29 €",
  },
  masterclass: {
    headline: "Le cap en 90 minutes",
    promise: "Une masterclass pour poser un cap clair, puis le faire tenir à votre équipe.",
    bullets: ["4 chapitres filmés", "Fiche de travail à télécharger", "Accès 12 mois, à votre rythme"],
    price: "89 €",
  },
};

export const DIGITAL_PRICING = {
  vat: "TVA incluse",
  payment: "Carte bancaire, paiement unique",
  effects: [
    "Contact créé ou retrouvé par son adresse e-mail (POST /api/contacts).",
    "Type « Client », étape « Client », étiquette de l'achat.",
    "Une Activité « Achat » est ajoutée à son historique.",
    "Séquence « Après achat » déclenchée, avec le lien de livraison.",
  ],
} as const;

export const DIGITAL_PUBLICATION = {
  status: "Publié",
  note: "Publié le 2 septembre, dernière mise à jour il y a 12 jours",
  url: "https://boutique.blm-consulting.test/le-carnet-du-leader",
  embed: '<a href="https://boutique.blm-consulting.test/le-carnet-du-leader" class="bouton">Acheter le carnet</a>',
  checks: [
    { label: "Le fichier est téléversé et lisible", ok: true },
    { label: "La page de vente a un titre et trois arguments", ok: true },
    { label: "Le prix est défini, TVA comprise", ok: true },
    { label: "Le paiement est connecté", ok: true },
    { label: "Un e-mail de livraison est rédigé", ok: false },
  ],
} as const;

export const DIGITAL_SALES = {
  views: 2430,
  sales: 153,
  revenue: 2907,
  recent: [
    { name: "Binta Camara", when: "il y a 2 h", amount: "19 €", isNew: true },
    { name: "Rokhaya Thiam", when: "hier", amount: "19 €", isNew: false },
    { name: "Mame Diarra Seck", when: "hier", amount: "19 €", isNew: false },
    { name: "Ibrahima Fall", when: "il y a 3 j", amount: "19 €", isNew: true },
    { name: "Sofia Mbaye", when: "il y a 4 j", amount: "19 €", isNew: true },
  ],
  sources: [
    { label: "Page de vente directe", value: 61, color: "prune" },
    { label: "E-mails et séquences", value: 49, color: "bleu" },
    { label: "Réseaux sociaux", value: 27, color: "ocre" },
    { label: "Articles du blog", value: 16, color: "menthe" },
  ],
} as const satisfies {
  views: number;
  sales: number;
  revenue: number;
  recent: readonly { name: string; when: string; amount: string; isNew: boolean }[];
  sources: readonly { label: string; value: number; color: TagColor }[];
};
