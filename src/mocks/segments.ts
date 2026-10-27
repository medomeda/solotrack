import { MOCK_CONTACTS } from "./contacts";
import type { MockContact, TagColor } from "./types";

export type SegmentRule = { readonly field: string; readonly operator: string; readonly value: string };

export type MockSegment = {
  readonly id: string;
  readonly name: string;
  readonly description: string;
  readonly color: TagColor;
  readonly rules: readonly SegmentRule[];
  readonly count: number;
  /** Variation sur 7 jours. */
  readonly delta: number;
  readonly usedBy: string;
  readonly memberIds: readonly string[];
};

const byIds = (ids: readonly string[]): readonly MockContact[] =>
  ids.map((id) => MOCK_CONTACTS.find((contact) => contact.id === id)).filter((c): c is MockContact => c !== undefined);

export const MOCK_SEGMENTS: readonly MockSegment[] = [
  {
    id: "chaudes-jamais-contactees",
    name: "Chaudes, jamais contactées",
    description: "Prospects au score élevé qui n'ont encore reçu aucun message de votre part.",
    color: "brique",
    rules: [
      { field: "Étiquette", operator: "est", value: "Chaud" },
      { field: "Dernière activité", operator: "il y a plus de", value: "7 jours" },
      { field: "Type", operator: "est", value: "Prospect" },
    ],
    count: 214,
    delta: 18,
    usedBy: "Séquence « Appel découverte »",
    memberIds: ["c14", "c01", "c03", "c08"],
  },
  {
    id: "quiz-30-jours",
    name: "Quiz terminé ce mois-ci",
    description: "Personnes arrivées par le quiz Talent Impact dans les 30 derniers jours.",
    color: "menthe",
    rules: [
      { field: "Origine", operator: "est", value: "Quiz Talent Impact" },
      { field: "Créé", operator: "il y a moins de", value: "30 jours" },
    ],
    count: 388,
    delta: 41,
    usedBy: "Séquence « Résultats du quiz »",
    memberIds: ["c01", "c03", "c09", "c18"],
  },
  {
    id: "webinaire-sans-rdv",
    name: "Webinaire vu, pas de rendez-vous",
    description: "Inscrits au webinaire qui n'ont pas pris rendez-vous : bonne cible pour une relance douce.",
    color: "orange",
    rules: [
      { field: "Étiquette", operator: "est", value: "Webinaire" },
      { field: "Rendez-vous", operator: "est", value: "Aucun" },
    ],
    count: 642,
    delta: -12,
    usedBy: "Campagne « Replay du webinaire »",
    memberIds: ["c10", "c13", "c04"],
  },
  {
    id: "entreprises-qualifiees",
    name: "Entreprises à qualifier",
    description: "Contacts rattachés à une entreprise, pour la formation des collaborateurs.",
    color: "bleu",
    rules: [
      { field: "Étiquette", operator: "est", value: "Entreprise" },
      { field: "Étape", operator: "est l'une de", value: "Contacté, Qualifié" },
    ],
    count: 57,
    delta: 4,
    usedBy: "Aucun usage pour l'instant",
    memberIds: ["c08", "c13", "c16"],
  },
  {
    id: "clientes-renouvellement",
    name: "Clientes à renouveler",
    description: "Clientes dont l'accompagnement se termine dans les 60 jours.",
    color: "olive",
    rules: [
      { field: "Type", operator: "est", value: "Client" },
      { field: "Fin d'accompagnement", operator: "dans moins de", value: "60 jours" },
    ],
    count: 36,
    delta: 3,
    usedBy: "Aucun usage pour l'instant",
    memberIds: ["c07", "c02", "c06"],
  },
  {
    id: "froides-a-reveiller",
    name: "Froides à réveiller",
    description: "Contacts inactifs depuis plus de 90 jours, avant un éventuel nettoyage de la base.",
    color: "ardoise",
    rules: [
      { field: "Étiquette", operator: "est", value: "Froid" },
      { field: "Dernière activité", operator: "il y a plus de", value: "90 jours" },
    ],
    count: 1196,
    delta: 27,
    usedBy: "Campagne « On se retrouve ? »",
    memberIds: ["c10", "c11", "c12", "c17"],
  },
];

export function segmentMembers(segment: MockSegment): readonly MockContact[] {
  return byIds(segment.memberIds);
}
