import type { MockStage, TagColor } from "./types";

export const MOCK_TODAY = "mardi 27 octobre 2026";

/** Parcours : répartition des 5 012 contacts par étape. */
export const FUNNEL: readonly { stage: MockStage; count: number; color: TagColor }[] = [
  { stage: "Nouveau", count: 2704, color: "ardoise" },
  { stage: "Contacté", count: 1380, color: "bleu" },
  { stage: "Qualifié", count: 512, color: "ocre" },
  { stage: "Client", count: 238, color: "olive" },
  { stage: "Élève actif", count: 178, color: "menthe" },
];

export const TOTAL_CONTACTS = FUNNEL.reduce((sum, row) => sum + row.count, 0);
export const SEGMENTED_CONTACTS = 3104;

export const REPLACED_TOOLS = [
  { tool: "Calendly", module: "Rendez-vous", phase: 4, state: "Prévu" },
  { tool: "Systeme.io", module: "Lead magnets, emails, formations", phase: 2, state: "En cours" },
  { tool: "n8n", module: "Contrat POST /api/contacts", phase: 2, state: "En cours" },
  { tool: "Zoom", module: "Visio intégrée", phase: 4, state: "Prévu" },
  { tool: "Canva / planning social", module: "Réseaux sociaux", phase: 5, state: "Prévu" },
  { tool: "Outils Google", module: "Contacts et suivi", phase: 1, state: "Fait" },
] as const;

const REPLACED_DONE = REPLACED_TOOLS.filter((row) => row.state === "Fait").length;
const REPLACED_IN_PROGRESS = REPLACED_TOOLS.filter((row) => row.state === "En cours").length;

export const SUCCESS_INDICATORS = [
  {
    id: "segmentation",
    label: "Base segmentée",
    value: "62 %",
    detail: `${SEGMENTED_CONTACTS.toLocaleString("fr-FR")} contacts sur ${TOTAL_CONTACTS.toLocaleString("fr-FR")}`,
    from: "départ : 0 %",
    progress: 62,
  },
  {
    id: "capture-rdv",
    label: "Capture vers rendez-vous",
    value: "6,8 %",
    detail: "sur 30 jours",
    from: "+1,4 pt",
    progress: null,
  },
  {
    id: "rdv-client",
    label: "Rendez-vous vers client",
    value: "41 %",
    detail: "sur 90 jours",
    from: "+3 pts",
    progress: null,
  },
  {
    id: "outils",
    label: "Outils remplacés",
    value: `${REPLACED_DONE} sur ${REPLACED_TOOLS.length}`,
    detail: `${REPLACED_IN_PROGRESS} en cours de remplacement`,
    from: "objectif : tous",
    progress: Math.round((REPLACED_DONE / REPLACED_TOOLS.length) * 100),
  },
] as const;

export const NEW_CONTACT_SERIES = ["Quiz", "Webinaire", "Formulaire", "Réseaux sociaux", "Challenge"] as const;
export const NEW_CONTACT_COLORS: readonly TagColor[] = ["menthe", "orange", "bleu", "prune", "ocre"];

/** 12 semaines, de la plus ancienne à la plus récente ; une valeur par série dans l'ordre ci-dessus. */
export const NEW_CONTACTS_BY_WEEK: readonly { week: string; values: readonly number[] }[] = [
  { week: "29 juill.", values: [14, 6, 5, 8, 0] },
  { week: "5 août", values: [16, 4, 6, 9, 0] },
  { week: "12 août", values: [12, 5, 4, 7, 0] },
  { week: "19 août", values: [15, 9, 5, 8, 0] },
  { week: "26 août", values: [18, 22, 6, 10, 0] },
  { week: "2 sept.", values: [17, 31, 7, 9, 0] },
  { week: "9 sept.", values: [19, 12, 8, 11, 0] },
  { week: "16 sept.", values: [21, 8, 6, 12, 9] },
  { week: "23 sept.", values: [20, 7, 9, 10, 24] },
  { week: "30 sept.", values: [22, 6, 7, 13, 31] },
  { week: "7 oct.", values: [24, 9, 8, 14, 18] },
  { week: "14 oct.", values: [26, 7, 10, 15, 6] },
];

export const TODO_TODAY = [
  {
    name: "Rokhaya Thiam",
    reason: "Challenge terminé hier, score 84 : proposer un appel découverte",
    score: 84,
    action: "Écrire",
  },
  {
    name: "Awa Diallo",
    reason: "Quiz terminé il y a 2 jours, aucune réponse à votre message",
    score: 82,
    action: "Relancer",
  },
  {
    name: "Aïssatou Kane",
    reason: "Deux entretiens passés, décision attendue cette semaine",
    score: 79,
    action: "Appeler",
  },
  {
    name: "Ousmane Sarr",
    reason: "Convention en attente côté employeur depuis 6 jours",
    score: 71,
    action: "Relancer",
  },
  { name: "Yacine Benali", reason: "A regardé le replay du webinaire jusqu'au bout", score: 47, action: "Écrire" },
] as const;

export const RECENT_ACTIVITY = [
  { kind: "stage", text: "Rokhaya Thiam passe à l'étape Qualifié", time: "il y a 1 h" },
  { kind: "quiz", text: "Mame Diarra Seck a terminé le quiz Talent Impact", time: "il y a 2 h" },
  { kind: "appointment", text: "Rendez-vous pris : Léa Fontaine, jeudi 14 h", time: "il y a 3 h" },
  { kind: "note", text: "Note ajoutée sur la fiche d'Aminata Traoré", time: "il y a 5 h" },
  { kind: "email", text: "Séquence « Bienvenue » : 148 envois, 61 % d'ouvertures", time: "hier" },
  { kind: "purchase", text: "Fatou Sow a acheté la formation « Révéler son leadership »", time: "hier" },
] as const;

export const UPCOMING_APPOINTMENTS = [
  { when: "Aujourd'hui, 16 h", who: "Aïssatou Kane", what: "Entretien de décision", mode: "Visio" },
  { when: "Mercredi, 10 h 30", who: "Sahel Logistique", what: "Cadrage formation d'équipe", mode: "Sur site" },
  { when: "Jeudi, 14 h", who: "Léa Fontaine", what: "Appel découverte", mode: "Visio" },
  { when: "Vendredi, 9 h", who: "Rokhaya Thiam", what: "Appel découverte", mode: "Téléphone" },
] as const;
