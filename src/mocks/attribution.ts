import type { TagColor } from "./types";

export type AttributionChannel = {
  readonly id: string;
  readonly name: string;
  readonly detail: string;
  readonly color: TagColor;
  readonly contacts: number;
  readonly appointments: number;
  readonly clients: number;
};

export const ATTRIBUTION_CHANNELS: readonly AttributionChannel[] = [
  {
    id: "quiz",
    name: "Quiz Talent Impact",
    detail: "utm_source=quiz",
    color: "menthe",
    contacts: 388,
    appointments: 41,
    clients: 17,
  },
  {
    id: "facebook",
    name: "Facebook, contenu organique",
    detail: "utm_source=facebook",
    color: "prune",
    contacts: 296,
    appointments: 14,
    clients: 4,
  },
  {
    id: "webinaire",
    name: "Webinaire « Révélez vos talents »",
    detail: "utm_source=webinaire",
    color: "orange",
    contacts: 264,
    appointments: 33,
    clients: 12,
  },
  {
    id: "challenge",
    name: "Challenge d'octobre",
    detail: "utm_source=challenge",
    color: "ocre",
    contacts: 188,
    appointments: 19,
    clients: 6,
  },
  {
    id: "formulaire",
    name: "Formulaire du site",
    detail: "utm_source=site",
    color: "bleu",
    contacts: 94,
    appointments: 22,
    clients: 11,
  },
  {
    id: "parrainage",
    name: "Parrainage",
    detail: "utm_source=parrainage",
    color: "olive",
    contacts: 31,
    appointments: 12,
    clients: 9,
  },
];

export const TOP_POSTS = [
  {
    title: "Les 3 signes que vous êtes prête pour une reconversion",
    network: "Facebook",
    date: "14 oct.",
    contacts: 58,
  },
  { title: "Replay : comment oser demander une augmentation", network: "Facebook", date: "2 oct.", contacts: 44 },
  { title: "Test : quel est votre talent dominant ?", network: "Instagram", date: "21 sept.", contacts: 37 },
  { title: "Témoignage d'Aminata : de comptable à consultante", network: "Facebook", date: "9 sept.", contacts: 29 },
] as const;

export const EXAMPLE_TRACKED_LINK =
  "https://blm.example/quiz?utm_source=facebook&utm_medium=social&utm_campaign=reconversion-octobre";
