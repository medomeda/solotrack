import {
  type ContactFilters,
  type ContactListQuery,
  DEFAULT_CONTACT_LIST_QUERY,
  serializeContactListQuery,
} from "@/server/schemas/contact-filters";

const numberFormatter = new Intl.NumberFormat("fr-FR");

/** Nombre au format français (« 1 238 »). */
export function formatCount(value: number): string {
  return numberFormatter.format(value);
}

/** Accord singulier / pluriel : 0 et 1 au singulier, comme en français. */
export function pluralize(count: number, singular: string, plural: string): string {
  return count > 1 ? plural : singular;
}

/** Adresse de la Liste pour une requête (seules les valeurs non par défaut figurent dans l'URL). */
export function contactsHref(query: ContactListQuery): string {
  const search = serializeContactListQuery(query).toString();
  return search ? `/contacts?${search}` : "/contacts";
}

/** Requête sans aucun filtre, en conservant le tri. */
export function clearFilters(query: ContactListQuery): ContactListQuery {
  return {
    ...DEFAULT_CONTACT_LIST_QUERY,
    sort: query.sort,
    dir: query.dir,
  };
}

/** Ajoute la valeur si elle est absente, la retire sinon. */
export function toggleValue<T>(values: readonly T[], value: T): T[] {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

/** Résumé sous le titre : texte historique sans filtre, « x résultats sur y contacts » avec filtre. */
export function describeContactTotal(total: number, overallTotal: number, hasFilters: boolean): string {
  if (!hasFilters) return `${formatCount(total)} ${pluralize(total, "contact", "contacts")}`;
  return `${formatCount(total)} ${pluralize(total, "résultat", "résultats")} sur ${formatCount(overallTotal)} ${pluralize(overallTotal, "contact", "contacts")}`;
}

/** Libellé d'un bouton-filtre : « Étape » ou « Étape · 2 ». */
export function filterButtonLabel(label: string, selectedCount: number): string {
  return selectedCount > 0 ? `${label} · ${selectedCount}` : label;
}

/** Filtres seuls (sans tri ni page), forme attendue par l'export et les actions groupées. */
export function pickFilters(query: ContactListQuery): ContactFilters {
  return {
    q: query.q,
    types: query.types,
    stageIds: query.stageIds,
    sourceIds: query.sourceIds,
    channels: query.channels,
    marketing: query.marketing,
    tagIds: query.tagIds,
    noTag: query.noTag,
    createdFrom: query.createdFrom,
    createdWithinDays: query.createdWithinDays,
    createdTo: query.createdTo,
  };
}
