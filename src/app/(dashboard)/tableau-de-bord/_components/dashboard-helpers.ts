import type { DashboardGranularity, DashboardTimelineBucket } from "@/server/schemas/dashboard-period";

const numberFormat = new Intl.NumberFormat("fr-FR");
// Les dates AAAA-MM-JJ sont lues à midi UTC : le jour affiché ne dépend pas du fuseau du serveur
const dayMonth = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
const fullDate = new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });
const monthYear = new Intl.DateTimeFormat("fr-FR", { month: "short", year: "numeric", timeZone: "UTC" });

function atNoon(isoDate: string): Date {
  return new Date(`${isoDate}T12:00:00.000Z`);
}

/** Date longue ; le premier du mois s'écrit « 1er » (Intl écrit « 1 »). */
export function formatFullDate(isoDate: string): string {
  return fullDate.format(atNoon(isoDate)).replace(/^1 /, "1er ");
}

export function formatCount(value: number): string {
  return numberFormat.format(value);
}

/** Part arrondie à l'unité ; 0 si le total est nul. Une part non nulle n'est jamais affichée « 0 % ». */
export function percentOf(value: number, total: number): number {
  if (total <= 0 || value <= 0) return 0;
  return Math.max(1, Math.round((value / total) * 100));
}

/** Comparaison à la période précédente de même durée, en toutes lettres. */
export function describeTrend(current: number, previous: number): string {
  if (previous === 0)
    return current === 0 ? "aucun sur la période précédente non plus" : "aucun sur la période précédente";
  const change = Math.round(((current - previous) / previous) * 100);
  if (change === 0) return `autant que sur la période précédente (${formatCount(previous)})`;
  const sign = change > 0 ? "+" : "−";
  return `${sign}${Math.abs(change)} % par rapport à la période précédente (${formatCount(previous)})`;
}

/** Libellé « N contact(s) ». */
export function contactsLabel(count: number): string {
  return `${formatCount(count)} contact${count > 1 ? "s" : ""}`;
}

/** « du 30 octobre au 28 novembre 2026 », ou « le 28 novembre 2026 » pour un seul jour. */
export function formatPeriodRange(from: string, to: string): string {
  if (from === to) return `le ${formatFullDate(from)}`;
  return `du ${formatFullDate(from)} au ${formatFullDate(to)}`;
}

/** Libellé court d'une barre du graphique, selon son pas. */
export function formatBucketLabel(bucket: Pick<DashboardTimelineBucket, "start">, granularity: DashboardGranularity) {
  if (granularity === "year") return bucket.start.slice(0, 4);
  if (granularity === "month") return monthYear.format(atNoon(bucket.start));
  return dayMonth.format(atNoon(bucket.start)).replace(/^1 /, "1er ");
}

/** Libellé complet d'une barre, pour les lecteurs d'écran et l'infobulle. */
export function describeBucket(bucket: DashboardTimelineBucket): string {
  return `${formatPeriodRange(bucket.start, bucket.end)} : ${contactsLabel(bucket.count)}`;
}

/** Lien vers la Liste filtrée (paramètres de `parseContactListQuery` : stage, source, tag, from, to). */
export function contactListHref(params: Partial<Record<"stage" | "source" | "tag" | "from" | "to", string>>): string {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) if (value) query.set(key, value);
  const search = query.toString();
  return search ? `/contacts?${search}` : "/contacts";
}
