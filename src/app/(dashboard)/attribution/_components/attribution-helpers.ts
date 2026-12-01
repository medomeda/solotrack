import type { AcquisitionChannel } from "@/db/constants";
import { channelLabel } from "@/lib/labels";
import { CONTACT_CHANNEL_NONE } from "@/server/schemas/contact-filters";
import type { AttributionCounts, AttributionRow } from "@/server/services/attribution";

const percentFormat = new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 });

/** Marque d'une valeur sans objet (taux à dénominateur nul, colonne « passage » d'un contact hors capture). */
export const NOT_APPLICABLE = "—";

/** Conversion = clients / nouveaux contacts ; `null` si aucun nouveau contact (jamais 0 % ni division par zéro). */
export function conversionRate(clients: number, newContacts: number): number | null {
  if (newContacts <= 0) return null;
  return (clients / newContacts) * 100;
}

/** « 12,5 % », « 8 % » ou « — ». Une conversion non nulle n'est jamais affichée « 0 % ». */
export function formatConversion(clients: number, newContacts: number): string {
  const rate = conversionRate(clients, newContacts);
  if (rate === null) return NOT_APPLICABLE;
  if (clients > 0 && rate < 0.1) return "< 0,1 %";
  return `${percentFormat.format(Math.round(rate * 10) / 10)} %`;
}

/** Largeur de la barre des nouveaux contacts, en % du plus grand effectif (0 si nul, au moins 2 % sinon). */
export function barWidth(value: number, max: number): number {
  if (value <= 0 || max <= 0) return 0;
  return Math.max((value / max) * 100, 2);
}

/** Plus grand nombre de nouveaux contacts d'une ligne, au moins 1 (évite la division par zéro). */
export function maxNewContacts(rows: readonly AttributionRow[]): number {
  return Math.max(1, ...rows.map((row) => row.newContacts));
}

/** Tri d'affichage : nouveaux contacts décroissants, puis libellé ; « Non attribué » toujours en dernier. */
export function orderRows(rows: readonly AttributionRow[]): AttributionRow[] {
  return [...rows].sort((a, b) => {
    if ((a.channel === null) !== (b.channel === null)) return a.channel === null ? 1 : -1;
    return b.newContacts - a.newContacts || channelLabel(a.channel).localeCompare(channelLabel(b.channel), "fr");
  });
}

/** Aucun passage, aucun contact, aucun client sur la période. */
export function isEmptyStats(total: AttributionCounts): boolean {
  return Object.values(total).every((value) => value === 0);
}

/** Liste filtrée sur le canal d'une ligne et la période : `/contacts?channel=<code|none>&from=…&to=…`. */
export function channelContactsHref(channel: AcquisitionChannel | null, from: string, to: string): string {
  const query = new URLSearchParams({ channel: channel ?? CONTACT_CHANNEL_NONE, from, to });
  return `/contacts?${query.toString()}`;
}
