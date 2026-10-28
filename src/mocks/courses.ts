import type { TagColor } from "./types";

export type MockProduct = {
  readonly name: string;
  readonly kind: "Formation";
  readonly access: string;
  readonly price: string;
  readonly learners: number;
  readonly revenue90d: number;
  /** Progression moyenne des élèves, null pour un produit sans parcours. */
  readonly completion: number | null;
  readonly status: "Publié" | "Brouillon";
  readonly color: TagColor;
};

export const PRODUCTS: readonly MockProduct[] = [
  {
    name: "Révéler son leadership",
    kind: "Formation",
    access: "Achat unique",
    price: "490 €",
    learners: 178,
    revenue90d: 31360,
    completion: 58,
    status: "Publié",
    color: "menthe",
  },
  {
    name: "Prise de parole en entreprise",
    kind: "Formation",
    access: "Abonnement",
    price: "39 € / mois",
    learners: 41,
    revenue90d: 4797,
    completion: 34,
    status: "Publié",
    color: "bleu",
  },
  {
    name: "Parcours cadres 2027",
    kind: "Formation",
    access: "Achat unique",
    price: "690 €",
    learners: 0,
    revenue90d: 0,
    completion: null,
    status: "Brouillon",
    color: "ardoise",
  },
];

export type LessonKind = "Vidéo" | "Texte" | "Quiz";

export type MockLesson = { readonly title: string; readonly kind: LessonKind; readonly duration: string };

export type MockModule = {
  readonly title: string;
  readonly lessons: readonly MockLesson[];
  readonly lessonCount: number;
};

/** Contenu détaillé des deux premiers modules ; les autres n'affichent que leur titre et leur nombre de leçons. */
export const COURSE_TITLE = "Révéler son leadership";

export const COURSE_MODULES: readonly MockModule[] = [
  {
    title: "1. Se connaître",
    lessonCount: 4,
    lessons: [
      { title: "Bienvenue dans la formation", kind: "Vidéo", duration: "4 min" },
      { title: "Votre style de leadership", kind: "Texte", duration: "8 min" },
      { title: "Cartographier vos forces", kind: "Vidéo", duration: "14 min" },
      { title: "Quiz : où en êtes-vous ?", kind: "Quiz", duration: "5 questions" },
    ],
  },
  {
    title: "2. Définir son cap",
    lessonCount: 6,
    lessons: [
      { title: "Pourquoi un cap clair change tout", kind: "Vidéo", duration: "9 min" },
      { title: "Les trois questions du cap", kind: "Texte", duration: "6 min" },
      { title: "Écrire sa phrase de cap", kind: "Vidéo", duration: "13 min" },
      { title: "Exercice : votre phrase de cap", kind: "Texte", duration: "15 min" },
      { title: "Tester son cap auprès d'un proche", kind: "Vidéo", duration: "7 min" },
      { title: "Quiz : valider le module", kind: "Quiz", duration: "6 questions" },
    ],
  },
  { title: "3. Embarquer son équipe", lessonCount: 7, lessons: [] },
  { title: "4. Décider sous pression", lessonCount: 6, lessons: [] },
  { title: "5. Ancrer les habitudes", lessonCount: 5, lessons: [] },
  { title: "6. Bilan et suite", lessonCount: 6, lessons: [] },
];

export const SELECTED_LESSON = {
  module: "2. Définir son cap",
  title: "Écrire sa phrase de cap",
  kind: "Vidéo",
  duration: "12 min 40",
  description:
    "Une phrase de cap tient en une ligne et se retient sans effort. Vous apprenez à partir d'une ambition floue pour arriver à une formulation que votre équipe peut répéter.",
  resources: [
    { name: "Fiche cap.pdf", detail: "PDF · 240 Ko" },
    { name: "Exemples de phrases de cap.pdf", detail: "PDF · 118 Ko" },
  ],
} as const;

export type MockLearner = {
  readonly name: string;
  readonly formation: string;
  readonly progress: number;
  readonly lastActivity: string;
  readonly access: string;
};

export const LEARNERS: readonly MockLearner[] = [
  {
    name: "Fatou Sow",
    formation: "Révéler son leadership",
    progress: 58,
    lastActivity: "hier",
    access: "Achat unique",
  },
  {
    name: "Aminata Traoré",
    formation: "Révéler son leadership",
    progress: 92,
    lastActivity: "il y a 2 h",
    access: "Achat unique",
  },
  {
    name: "Khady Gueye",
    formation: "Prise de parole en entreprise",
    progress: 41,
    lastActivity: "il y a 3 jours",
    access: "Abonnement",
  },
  {
    name: "Mamadou Sy",
    formation: "Révéler son leadership",
    progress: 23,
    lastActivity: "il y a 9 jours",
    access: "Achat unique",
  },
  {
    name: "Mame Diarra Seck",
    formation: "Masterclass : le cap en 90 minutes",
    progress: 100,
    lastActivity: "il y a 5 jours",
    access: "Achat unique",
  },
  {
    name: "Cheikh Diop",
    formation: "Prise de parole en entreprise",
    progress: 12,
    lastActivity: "il y a 14 jours",
    access: "Abonnement",
  },
];

export const LEARNER_SPACE = {
  name: "Fatou",
  formation: "Révéler son leadership",
  progress: 58,
  next: { module: "Module 3", lesson: "Leçon 2 : Faire adhérer sans imposer", duration: "11 min" },
  modules: [
    { title: "1. Se connaître", done: 4, total: 4 },
    { title: "2. Définir son cap", done: 6, total: 6 },
    { title: "3. Embarquer son équipe", done: 1, total: 7 },
    { title: "4. Décider sous pression", done: 0, total: 6 },
    { title: "5. Ancrer les habitudes", done: 0, total: 5 },
    { title: "6. Bilan et suite", done: 0, total: 6 },
  ],
} as const;

export const COURSE_STATS = {
  revenue90d: 36157,
  activeLearners: 178,
  completion: 58,
  conversion: "9,2 %",
} as const;

/** Prix et accès de la formation « Révéler son leadership » (étape 2 du constructeur). */
export const FORMATION_PRICING = {
  rows: [
    { label: "Prix", value: "490 €, TVA incluse" },
    { label: "Type d'accès", value: "Achat unique" },
    { label: "Durée d'accès", value: "Illimitée" },
    { label: "Paiement en plusieurs fois", value: "3 mensualités de 170 €" },
    { label: "Ouverture des modules", value: "Tous dès l'achat" },
  ],
  effects: [
    "Contact créé ou retrouvé par son adresse e-mail (POST /api/contacts).",
    "Type « Élève », étape « Élève actif », étiquette de la formation.",
    "Une Activité « Achat » est ajoutée à son historique.",
    "Accès à l'espace apprenant et e-mail de bienvenue avec son lien de connexion.",
  ],
} as const;

export const FORMATION_PUBLICATION = {
  status: "Publié",
  note: "Publiée le 18 mars, dernière mise à jour il y a 4 jours",
  url: "https://formation.blm-consulting.test/reveler-son-leadership",
  embed:
    '<a href="https://formation.blm-consulting.test/reveler-son-leadership" class="bouton">Découvrir la formation</a>',
  checks: [
    { label: "6 modules, chacun avec au moins une leçon", ok: true },
    { label: "Chaque module se termine par un quiz de validation", ok: false },
    { label: "Le prix et le type d'accès sont définis", ok: true },
    { label: "La page de présentation est rédigée", ok: true },
    { label: "L'e-mail de bienvenue est actif", ok: true },
  ],
} as const;

/** Élèves ayant ouvert au moins une leçon de chaque module : là où l'on perd du monde. */
export const FORMATION_REACH = [
  { label: "1. Se connaître", value: 178 },
  { label: "2. Définir son cap", value: 161 },
  { label: "3. Embarquer son équipe", value: 119 },
  { label: "4. Décider sous pression", value: 84 },
  { label: "5. Ancrer les habitudes", value: 52 },
  { label: "6. Bilan et suite", value: 38 },
] as const;
