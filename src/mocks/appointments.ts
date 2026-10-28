import type { TagColor } from "./types";

export type AppointmentType = "Appel découverte" | "Entretien de décision" | "Cadrage entreprise" | "Point de suivi";

export const APPOINTMENT_TYPES: readonly {
  readonly name: AppointmentType;
  readonly duration: number;
  readonly mode: string;
  readonly color: TagColor;
  readonly description: string;
}[] = [
  {
    name: "Appel découverte",
    duration: 30,
    mode: "Visio ou téléphone",
    color: "bleu",
    description: "Premier échange gratuit : comprendre la situation et le besoin.",
  },
  {
    name: "Entretien de décision",
    duration: 45,
    mode: "Visio",
    color: "ocre",
    description: "Présenter l'accompagnement et répondre aux dernières questions.",
  },
  {
    name: "Cadrage entreprise",
    duration: 90,
    mode: "Sur site ou visio",
    color: "prune",
    description: "Cadrer une formation d'équipe avec le commanditaire.",
  },
  {
    name: "Point de suivi",
    duration: 30,
    mode: "Visio ou téléphone",
    color: "olive",
    description: "Réservé aux clients en cours d'accompagnement.",
  },
];

export type MockAppointment = {
  /** 0 = lundi 26 octobre … 4 = vendredi 30 octobre. */
  readonly day: number;
  /** Heures décimales : 9.5 = 9 h 30. */
  readonly start: number;
  readonly end: number;
  readonly who: string;
  readonly type: AppointmentType;
  readonly mode: string;
  readonly status: "Passé" | "Confirmé" | "À confirmer";
};

export const WEEK_DAYS = [
  { short: "Lun.", date: 26 },
  { short: "Mar.", date: 27 },
  { short: "Mer.", date: 28 },
  { short: "Jeu.", date: 29 },
  { short: "Ven.", date: 30 },
] as const;

/** Aujourd'hui : mardi 27 octobre. */
export const TODAY_INDEX = 1;
export const WEEK_START_HOUR = 8;
export const WEEK_END_HOUR = 18;

export const WEEK_APPOINTMENTS: readonly MockAppointment[] = [
  { day: 0, start: 10, end: 10.5, who: "Moussa Ndiaye", type: "Appel découverte", mode: "Visio", status: "Passé" },
  { day: 0, start: 14, end: 14.5, who: "Mamadou Sy", type: "Point de suivi", mode: "Téléphone", status: "Passé" },
  { day: 1, start: 9.5, end: 10, who: "Cheikh Diop", type: "Appel découverte", mode: "Visio", status: "Passé" },
  { day: 1, start: 11, end: 11.5, who: "Awa Diallo", type: "Appel découverte", mode: "Visio", status: "Confirmé" },
  {
    day: 1,
    start: 16,
    end: 16.75,
    who: "Aïssatou Kane",
    type: "Entretien de décision",
    mode: "Visio",
    status: "Confirmé",
  },
  {
    day: 2,
    start: 10.5,
    end: 12,
    who: "Sahel Logistique",
    type: "Cadrage entreprise",
    mode: "Sur site",
    status: "Confirmé",
  },
  { day: 2, start: 15, end: 15.5, who: "Ndèye Faye", type: "Appel découverte", mode: "Visio", status: "À confirmer" },
  { day: 3, start: 11, end: 11.5, who: "Ibrahima Fall", type: "Appel découverte", mode: "Visio", status: "Confirmé" },
  { day: 3, start: 14, end: 14.5, who: "Léa Fontaine", type: "Appel découverte", mode: "Visio", status: "Confirmé" },
  {
    day: 4,
    start: 9,
    end: 9.5,
    who: "Rokhaya Thiam",
    type: "Appel découverte",
    mode: "Téléphone",
    status: "Confirmé",
  },
  {
    day: 4,
    start: 16,
    end: 16.75,
    who: "Mariama Ba",
    type: "Entretien de décision",
    mode: "Visio",
    status: "À confirmer",
  },
];

export function appointmentColor(type: AppointmentType): TagColor {
  return APPOINTMENT_TYPES.find((item) => item.name === type)?.color ?? "ardoise";
}

export function formatHour(hour: number): string {
  const whole = Math.floor(hour);
  const minutes = Math.round((hour - whole) * 60);
  return minutes === 0 ? `${whole} h` : `${whole} h ${String(minutes).padStart(2, "0")}`;
}

export const APPOINTMENT_STATS = {
  week: 11,
  presenceRate: 88,
  noShowAvoided: 4,
  captureToAppointment: "6,8 %",
  appointmentToClient: "41 %",
} as const;

export const AVAILABILITY: readonly { readonly day: string; readonly ranges: readonly string[] }[] = [
  { day: "Lundi", ranges: ["9 h – 12 h", "14 h – 18 h"] },
  { day: "Mardi", ranges: ["9 h – 12 h", "14 h – 18 h"] },
  { day: "Mercredi", ranges: ["9 h – 12 h"] },
  { day: "Jeudi", ranges: ["9 h – 12 h", "14 h – 18 h"] },
  { day: "Vendredi", ranges: ["9 h – 13 h"] },
  { day: "Samedi", ranges: [] },
  { day: "Dimanche", ranges: [] },
];

export const AVAILABILITY_RULES = [
  { label: "Temps de pause entre deux rendez-vous", value: "15 minutes" },
  { label: "Délai minimum avant réservation", value: "12 heures" },
  { label: "Réservable jusqu'à", value: "30 jours à l'avance" },
  { label: "Fuseau horaire", value: "Europe/Paris" },
] as const;

export const BLOCKED_DATES = [
  { date: "Dimanche 1er novembre", reason: "Toussaint" },
  { date: "Mercredi 11 novembre", reason: "Jour férié" },
  { date: "Du 21 au 31 décembre", reason: "Vacances" },
] as const;

export const EXTERNAL_CALENDARS = [
  { name: "Google Agenda · medo@blm-consulting.test", detail: "Lecture et écriture, synchronisé il y a 4 min" },
  { name: "Agenda personnel · medo.perso@exemple.test", detail: "Lecture seule : bloque les créneaux déjà pris" },
] as const;

/** Créneaux du jeudi 29 octobre, tels qu'un visiteur les verrait sur la page de réservation. */
export const BOOKING_SLOTS: readonly { readonly time: string; readonly isTaken: boolean }[] = [
  { time: "9 h 00", isTaken: false },
  { time: "9 h 30", isTaken: false },
  { time: "10 h 00", isTaken: false },
  { time: "10 h 30", isTaken: true },
  { time: "11 h 00", isTaken: true },
  { time: "11 h 30", isTaken: false },
  { time: "14 h 00", isTaken: true },
  { time: "14 h 30", isTaken: false },
  { time: "15 h 00", isTaken: false },
  { time: "16 h 30", isTaken: false },
  { time: "17 h 00", isTaken: false },
];

/** Octobre 2026 : le 1er est un jeudi ; ouvert du mardi 27 au vendredi 30 (jours ouvrés restants). */
export const BOOKING_MONTH = {
  label: "Octobre 2026",
  firstWeekday: 3,
  days: 31,
  openDays: [27, 28, 29, 30],
  selected: 29,
};

export const REMINDERS = [
  {
    when: "La veille, à 9 h",
    channel: "E-mail",
    text: "Rappel : votre rendez-vous demain à {heure}, avec le lien de visio.",
  },
  { when: "1 heure avant", channel: "E-mail", text: "C'est bientôt l'heure : voici le lien pour nous rejoindre." },
  { when: "Après une absence", channel: "E-mail", text: "Nous nous sommes manqués : choisissez un nouveau créneau." },
] as const;
