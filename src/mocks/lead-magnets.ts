import type { TagColor } from "./types";

export type LeadMagnetKind = "Quiz" | "Webinaire" | "Challenge" | "Formulaire";

export type MockLeadMagnet = {
  readonly slug: "quiz" | "webinaire" | "challenge" | "formulaire";
  readonly name: string;
  readonly kind: LeadMagnetKind;
  readonly status: "Actif" | "Programmé" | "Terminé";
  readonly statusDetail: string;
  readonly color: TagColor;
  readonly visits: number;
  readonly contacts: number;
  /** Contacts captés par semaine, 8 dernières semaines. */
  readonly trend: readonly number[];
};

export const LEAD_MAGNETS: readonly MockLeadMagnet[] = [
  {
    slug: "quiz",
    name: "Quiz Talent Impact",
    kind: "Quiz",
    status: "Actif",
    statusDetail: "Depuis le 12 mars",
    color: "menthe",
    visits: 3420,
    contacts: 388,
    trend: [31, 34, 38, 41, 46, 52, 58, 61],
  },
  {
    slug: "webinaire",
    name: "Webinaire « Révélez vos talents »",
    kind: "Webinaire",
    status: "Programmé",
    statusDetail: "Jeudi 5 novembre, 19 h",
    color: "orange",
    visits: 1980,
    contacts: 264,
    trend: [0, 0, 22, 48, 31, 12, 64, 87],
  },
  {
    slug: "challenge",
    name: "Challenge d'octobre : 5 jours pour oser",
    kind: "Challenge",
    status: "Terminé",
    statusDetail: "Du 9 au 13 octobre",
    color: "ocre",
    visits: 1410,
    contacts: 188,
    trend: [0, 0, 0, 0, 9, 24, 131, 24],
  },
  {
    slug: "formulaire",
    name: "Formulaire de contact du site",
    kind: "Formulaire",
    status: "Actif",
    statusDetail: "Page « Contact »",
    color: "bleu",
    visits: 1210,
    contacts: 94,
    trend: [9, 11, 10, 12, 13, 12, 14, 13],
  },
];

export const QUIZ_FUNNEL = [
  { label: "Visites de la page", value: 3420 },
  { label: "Quiz commencé", value: 2105 },
  { label: "Quiz terminé", value: 1288 },
  { label: "E-mail laissé (contact créé)", value: 388 },
  { label: "Rendez-vous pris", value: 41 },
  { label: "Clientes", value: 17 },
] as const;

export type QuizAnswer = { readonly text: string; readonly profile: string };

export const QUIZ_QUESTIONS: readonly {
  readonly id: string;
  readonly text: string;
  readonly answers: readonly QuizAnswer[];
}[] = [
  {
    id: "q1",
    text: "Quand vous pensez à votre travail idéal, qu'est-ce qui vous anime le plus ?",
    answers: [
      { text: "Construire une vision et un plan pour y arriver", profile: "Stratège" },
      { text: "Inventer des choses nouvelles", profile: "Créative" },
      { text: "Entraîner une équipe vers un objectif", profile: "Leader" },
      { text: "Aider quelqu'un à avancer concrètement", profile: "Accompagnante" },
    ],
  },
  {
    id: "q2",
    text: "Face à un imprévu au travail, votre premier réflexe est de…",
    answers: [
      { text: "Analyser la situation avant d'agir", profile: "Stratège" },
      { text: "Chercher une solution originale", profile: "Créative" },
      { text: "Rassembler les personnes concernées", profile: "Leader" },
      { text: "Écouter ce que chacun ressent", profile: "Accompagnante" },
    ],
  },
  {
    id: "q3",
    text: "Qu'est-ce qui vous freine le plus aujourd'hui ?",
    answers: [
      { text: "Je ne sais pas par où commencer", profile: "Stratège" },
      { text: "Je doute de la valeur de mes idées", profile: "Créative" },
      { text: "Je ne trouve pas ma place dans mon poste", profile: "Leader" },
      { text: "Je donne beaucoup et je m'oublie", profile: "Accompagnante" },
    ],
  },
  {
    id: "q4",
    text: "Dans un an, vous aimeriez avoir…",
    answers: [
      { text: "Une activité complémentaire qui rapporte", profile: "Stratège" },
      { text: "Un projet personnel qui me ressemble", profile: "Créative" },
      { text: "Un poste à responsabilités", profile: "Leader" },
      { text: "Un métier qui aide les autres", profile: "Accompagnante" },
    ],
  },
];

export const QUIZ_PROFILES: readonly { name: string; share: number; color: TagColor }[] = [
  { name: "Stratège", share: 34, color: "ardoise" },
  { name: "Leader", share: 27, color: "brique" },
  { name: "Créative", share: 22, color: "prune" },
  { name: "Accompagnante", share: 17, color: "menthe" },
];

/** Principe de révélation 70/30 (PRD §4) : ce que le visiteur reçoit, et ce qui reste réservé à l'accompagnement. */
export const QUIZ_RESULT = {
  profile: "Stratège",
  free: {
    summary: "Vous voyez les choses à long terme et vous aimez construire des plans qui tiennent.",
    strengths: ["Clarté d'analyse", "Sens de l'organisation", "Capacité à décider avec peu d'éléments"],
    exercise: "Écrivez, en dix minutes, les trois décisions que vous repoussez depuis plus d'un mois.",
  },
  locked: {
    title: "Votre plan d'action personnalisé sur 90 jours",
    teaser: "Trois priorités, ordonnées selon votre situation, vos contraintes et votre secteur.",
  },
} as const;

export const WEBINAR = {
  title: "Révélez vos talents",
  when: "Jeudi 5 novembre 2026, 19 h (heure de Paris)",
  capacity: 300,
  registered: 182,
  newContacts: 64,
  /** Inscriptions par jour, 14 derniers jours. */
  registrationsByDay: [3, 5, 4, 9, 14, 12, 8, 11, 17, 21, 13, 19, 24, 22],
  previous: { date: "9 septembre", registered: 214, present: 112, appointments: 33 },
  reminders: [
    { when: "À l'inscription", what: "Confirmation et lien d'accès", status: "Actif" },
    { when: "La veille, 18 h", what: "Rappel avec l'ordre du jour", status: "Actif" },
    { when: "1 heure avant", what: "Lien de connexion", status: "Actif" },
    { when: "1 heure après", what: "Replay et offre d'accompagnement", status: "Actif" },
    { when: "Le lendemain", what: "Relance aux absents", status: "Brouillon" },
  ],
  registrants: [
    { name: "Rokhaya Thiam", source: "Challenge d'octobre", when: "il y a 1 h", isNew: false },
    { name: "Binta Camara", source: "Réseaux sociaux", when: "il y a 3 h", isNew: true },
    { name: "Mame Diarra Seck", source: "Quiz Talent Impact", when: "hier", isNew: false },
    { name: "Léa Fontaine", source: "Formulaire de contact", when: "hier", isNew: false },
    { name: "Sofia Mbaye", source: "Réseaux sociaux", when: "il y a 2 j", isNew: true },
  ],
} as const;

export const CHALLENGE = {
  title: "Challenge d'octobre : 5 jours pour oser",
  dates: "Du 9 au 13 octobre 2026",
  participants: 188,
  appointments: 19,
  clients: 6,
  days: [
    { day: 1, title: "Nommer ce que vous voulez vraiment", participants: 188, opens: 71 },
    { day: 2, title: "Repérer vos talents déjà là", participants: 151, opens: 64 },
    { day: 3, title: "Passer du doute à une première action", participants: 126, opens: 58 },
    { day: 4, title: "Parler de vous sans vous excuser", participants: 109, opens: 55 },
    { day: 5, title: "Construire votre plan et l'offre d'accompagnement", participants: 97, opens: 61 },
  ],
} as const;

export const FORM_FIELDS = [
  { label: "Prénom", type: "Texte", required: false },
  { label: "Nom", type: "Texte", required: false },
  { label: "Adresse e-mail", type: "E-mail", required: true },
  { label: "Téléphone", type: "Téléphone", required: false },
  { label: "Vous êtes", type: "Choix : Particulière, Entreprise", required: true },
  { label: "Votre message", type: "Texte long", required: false },
] as const;
