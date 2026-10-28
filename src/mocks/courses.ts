import type { TagColor } from "./types";

export type MockProduct = {
  readonly name: string;
  readonly kind: "Formation" | "Masterclass" | "Ebook";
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
    name: "Masterclass : le cap en 90 minutes",
    kind: "Masterclass",
    access: "Achat unique",
    price: "89 €",
    learners: 127,
    revenue90d: 6764,
    completion: 81,
    status: "Publié",
    color: "ocre",
  },
  {
    name: "Le carnet du leader",
    kind: "Ebook",
    access: "Achat unique",
    price: "19 €",
    learners: 212,
    revenue90d: 2907,
    completion: null,
    status: "Publié",
    color: "prune",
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
  revenue90d: 45828,
  activeLearners: 178,
  completion: 58,
  conversion: "9,2 %",
} as const;
