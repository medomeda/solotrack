import type { ContactType } from "@/db/constants";
import { CONTACT_TYPE_LABELS } from "@/lib/labels";

const dateFormatter = new Intl.DateTimeFormat("fr-FR", { dateStyle: "medium", timeZone: "Europe/Paris" });

/** Date au format français, fuseau fixe pour un rendu identique côté serveur et côté navigateur. */
export function formatDate(date: Date): string {
  return dateFormatter.format(date);
}

export function formatContactType(type: ContactType): string {
  return CONTACT_TYPE_LABELS[type];
}

/** Nom affiché : « Prénom Nom », à défaut l'adresse e-mail. */
export function getDisplayName(contact: { firstName: string | null; lastName: string | null; email: string }): string {
  const name = [contact.firstName, contact.lastName].filter(Boolean).join(" ");
  return name || contact.email;
}
