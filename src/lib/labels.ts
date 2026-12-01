import type { AcquisitionChannel, ContactType } from "@/db/constants";

/** Libellés officiels de l'interface (PRD Phase 1 §2) : jamais d'identifiant technique affiché. */
export const CONTACT_TYPE_LABELS: Record<ContactType, string> = {
  prospect: "Prospect",
  client: "Client",
  student: "Élève",
};

/** Libellés français des canaux d'arrivée (ADR 007). « Non attribué » n'est pas un canal : c'est l'absence de canal (NULL). */
export const CHANNEL_LABELS: Record<AcquisitionChannel, string> = {
  facebook: "Facebook",
  instagram: "Instagram",
  whatsapp: "WhatsApp",
  email: "E-mail",
  linkedin: "LinkedIn",
  youtube: "YouTube",
  tiktok: "TikTok",
  search: "Recherche",
  referral: "Recommandation",
  website: "Site web",
  other: "Autre",
  direct: "Lien direct",
};

export const UNATTRIBUTED_CHANNEL_LABEL = "Non attribué";

/** Libellé d'un canal stocké : NULL -> « Non attribué », valeur inconnue -> « Autre ». */
export function channelLabel(channel: string | null | undefined): string {
  if (channel === null || channel === undefined) return UNATTRIBUTED_CHANNEL_LABEL;
  return (CHANNEL_LABELS as Record<string, string | undefined>)[channel] ?? CHANNEL_LABELS.other;
}

/**
 * Canal d'une arrivée en une ligne : « Instagram », « Instagram · campagne lancement-juin ».
 * « (déclaré) » quand le canal vient de ce que la personne a dit (« connu par ») et non d'une trace technique.
 */
export function describeAcquisition(
  acquisition: { channel: string; campaign: string | null; isDeclared: boolean } | null,
): string {
  if (!acquisition) return UNATTRIBUTED_CHANNEL_LABEL;
  const label = `${channelLabel(acquisition.channel)}${acquisition.isDeclared ? " (déclaré)" : ""}`;
  return acquisition.campaign ? `${label} · campagne ${acquisition.campaign}` : label;
}
