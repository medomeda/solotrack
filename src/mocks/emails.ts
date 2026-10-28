import type { TagColor } from "./types";

export type MockSequence = {
  readonly id: string;
  readonly name: string;
  readonly trigger: string;
  readonly steps: number;
  readonly enrolled: number;
  readonly openRate: number;
  readonly clickRate: number;
  readonly status: "Active" | "En pause";
};

export const SEQUENCES: readonly MockSequence[] = [
  {
    id: "bienvenue",
    name: "Bienvenue",
    trigger: "Un nouveau contact est créé",
    steps: 4,
    enrolled: 1820,
    openRate: 61,
    clickRate: 11,
    status: "Active",
  },
  {
    id: "resultats-quiz",
    name: "Résultats du quiz",
    trigger: "Étiquette « Quiz terminé » ajoutée",
    steps: 5,
    enrolled: 388,
    openRate: 58,
    clickRate: 14,
    status: "Active",
  },
  {
    id: "appel-decouverte",
    name: "Appel découverte",
    trigger: "Le contact passe à l'étape Qualifié",
    steps: 3,
    enrolled: 512,
    openRate: 66,
    clickRate: 19,
    status: "Active",
  },
  {
    id: "replay-webinaire",
    name: "Replay du webinaire",
    trigger: "Étiquette « Webinaire » ajoutée",
    steps: 3,
    enrolled: 264,
    openRate: 49,
    clickRate: 9,
    status: "Active",
  },
  {
    id: "reactivation",
    name: "Réactivation",
    trigger: "Aucune activité depuis 90 jours",
    steps: 2,
    enrolled: 1196,
    openRate: 22,
    clickRate: 2,
    status: "En pause",
  },
];

export type FlowNode =
  | { readonly kind: "trigger"; readonly label: string; readonly detail: string }
  | {
      readonly kind: "email";
      readonly label: string;
      readonly detail: string;
      readonly sent: number;
      readonly openRate: number;
      readonly clickRate: number;
    }
  | { readonly kind: "wait"; readonly label: string }
  | { readonly kind: "action"; readonly label: string; readonly detail: string };

/** Séquence « Résultats du quiz » : déclencheur, e-mails, attentes, puis action sur le contact. */
export const QUIZ_SEQUENCE_FLOW: readonly FlowNode[] = [
  { kind: "trigger", label: "Étiquette « Quiz terminé » ajoutée", detail: "388 contacts sont entrés dans la séquence" },
  {
    kind: "email",
    label: "Vos résultats et votre profil",
    detail: "Immédiatement",
    sent: 388,
    openRate: 78,
    clickRate: 31,
  },
  { kind: "wait", label: "Attendre 2 jours" },
  {
    kind: "email",
    label: "Ce que votre talent dominant change au quotidien",
    detail: "J+2",
    sent: 371,
    openRate: 62,
    clickRate: 17,
  },
  { kind: "wait", label: "Attendre 3 jours" },
  {
    kind: "email",
    label: "Témoignage : de comptable à consultante",
    detail: "J+5",
    sent: 359,
    openRate: 54,
    clickRate: 12,
  },
  { kind: "wait", label: "Attendre 2 jours" },
  {
    kind: "email",
    label: "Réservez votre appel découverte",
    detail: "J+7",
    sent: 347,
    openRate: 51,
    clickRate: 16,
  },
  { kind: "action", label: "Ajouter l'étiquette « Chaud »", detail: "Si le lien de rendez-vous a été cliqué" },
];

export type MockCampaign = {
  readonly id: string;
  readonly name: string;
  readonly segment: string;
  readonly status: "Envoyée" | "Programmée" | "Brouillon";
  readonly date: string;
  readonly recipients: number;
  readonly openRate: number | null;
  readonly clickRate: number | null;
  readonly unsubscribed: number | null;
};

export const CAMPAIGNS: readonly MockCampaign[] = [
  {
    id: "offre-novembre",
    name: "Offre d'accompagnement de novembre",
    segment: "Chaudes, jamais contactées",
    status: "Programmée",
    date: "Mardi 3 novembre, 8 h",
    recipients: 214,
    openRate: null,
    clickRate: null,
    unsubscribed: null,
  },
  {
    id: "replay",
    name: "Replay du webinaire de septembre",
    segment: "Webinaire vu, pas de rendez-vous",
    status: "Envoyée",
    date: "12 octobre",
    recipients: 642,
    openRate: 48,
    clickRate: 9,
    unsubscribed: 3,
  },
  {
    id: "newsletter-octobre",
    name: "Newsletter d'octobre",
    segment: "Toute la base (consentement valide)",
    status: "Envoyée",
    date: "1 octobre",
    recipients: 4408,
    openRate: 41,
    clickRate: 6,
    unsubscribed: 12,
  },
  {
    id: "on-se-retrouve",
    name: "On se retrouve ?",
    segment: "Froides à réveiller",
    status: "Brouillon",
    date: "Non programmée",
    recipients: 1196,
    openRate: null,
    clickRate: null,
    unsubscribed: null,
  },
];

export type MockTemplate = {
  readonly id: string;
  readonly name: string;
  readonly kind: string;
  readonly usedIn: number;
  readonly color: TagColor;
};

export const TEMPLATES: readonly MockTemplate[] = [
  { id: "t1", name: "Bienvenue chaleureuse", kind: "Séquence", usedIn: 1, color: "menthe" },
  { id: "t2", name: "Résultats de quiz", kind: "Séquence", usedIn: 2, color: "ocre" },
  { id: "t3", name: "Invitation à un webinaire", kind: "Campagne", usedIn: 3, color: "orange" },
  { id: "t4", name: "Témoignage cliente", kind: "Campagne", usedIn: 4, color: "prune" },
  { id: "t5", name: "Rappel de rendez-vous", kind: "Transactionnel", usedIn: 1, color: "bleu" },
  { id: "t6", name: "Newsletter mensuelle", kind: "Campagne", usedIn: 6, color: "ardoise" },
];

export const EMAIL_STATS = {
  openRate: 52,
  clickRate: 8.4,
  unsubscribeRate: 0.3,
  sent30d: 6840,
  /** Taux d'ouverture et de clic par semaine, 12 semaines. */
  openSeries: [44, 46, 45, 49, 51, 50, 53, 55, 52, 54, 53, 52],
  clickSeries: [5.1, 5.8, 5.4, 6.6, 7.2, 7.0, 7.9, 8.8, 8.1, 8.6, 8.2, 8.4],
} as const;

export const CONSENT = {
  valid: 4408,
  unknown: 604,
  unsubscribed: 112,
  /** Sur 30 jours. */
  unsubscribed30d: 31,
} as const;
