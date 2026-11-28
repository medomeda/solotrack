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

/**
 * Numéro au format attendu par `wa.me` (indicatif pays + numéro, chiffres seuls), ou null s'il est inexploitable.
 * « +… » et « 00… » sont internationaux ; un numéro national à 10 chiffres commençant par 0 est lu comme français.
 */
export function toWhatsAppNumber(phone: string | null): string | null {
  if (!phone) return null;
  const compact = phone.replace(/[\s.\-()/]/g, "");
  let digits: string;
  if (compact.startsWith("+")) digits = compact.slice(1);
  else if (compact.startsWith("00")) digits = compact.slice(2);
  else if (/^0\d{9}$/.test(compact)) digits = `33${compact.slice(1)}`;
  else return null;
  return /^[1-9]\d{7,14}$/.test(digits) ? digits : null;
}

/** Nom affiché : « Prénom Nom », à défaut l'adresse e-mail. */
export function getDisplayName(contact: { firstName: string | null; lastName: string | null; email: string }): string {
  const name = [contact.firstName, contact.lastName].filter(Boolean).join(" ");
  return name || contact.email;
}
