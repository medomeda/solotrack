import { z } from "zod";

import { ACQUISITION_CHANNELS, CONTACT_TYPES, MARKETING_STATES } from "@/db/constants";

/** Longueur maximale de la recherche texte. */
export const CONTACT_SEARCH_MAX_LENGTH = 100;
/** Nombre maximal de valeurs par facette (garde-fou contre les URL abusives). */
export const CONTACT_FACET_MAX_VALUES = 50;
/** Valeur spéciale de `tag` dans l'URL : contacts sans aucune étiquette. */
export const CONTACT_TAG_NONE = "none";
/** Valeur spéciale de `channel` dans l'URL et de la facette `channels` : contacts « Non attribué » (canal NULL). */
export const CONTACT_CHANNEL_NONE = "none";
const MAX_PAGE = 1_000_000;
/** Durée glissante maximale du filtre « créé depuis moins de N jours ». */
export const CONTACT_WITHIN_DAYS_MAX = 3650;

export const CONTACT_SORTS = ["created", "name"] as const;
export const CONTACT_SORT_DIRECTIONS = ["asc", "desc"] as const;

/** Date calendaire AAAA-MM-JJ réellement existante (2026-02-30 est refusée). */
function isCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

const withinDaysSchema = z.number().int().min(1).max(CONTACT_WITHIN_DAYS_MAX);
const dateSchema = z.string().refine(isCalendarDate, "Date invalide");
const uuidSchema = z.uuid("Identifiant invalide");
const facet = <T extends z.ZodType>(item: T) => z.array(item).max(CONTACT_FACET_MAX_VALUES).default([]);

/**
 * Filtres de la liste des contacts (sans tri ni pagination) : réutilisés par la liste, l'export
 * et les actions groupées. Dans une facette les valeurs s'additionnent (OU), entre facettes c'est un ET.
 */
export const contactFiltersSchema = z.object({
  /** Recherche texte : chaque mot doit se trouver dans le prénom, le nom ou l'e-mail. */
  q: z
    .string()
    .trim()
    .max(CONTACT_SEARCH_MAX_LENGTH, "Recherche trop longue")
    .refine((value) => !value.includes("\0"), "Caractère non autorisé")
    .default(""),
  types: facet(z.enum(CONTACT_TYPES)),
  stageIds: facet(uuidSchema),
  sourceIds: facet(uuidSchema),
  /** Premier canal (ADR 007) : codes de `ACQUISITION_CHANNELS` et/ou `none` (« Non attribué »), OU entre valeurs. */
  channels: facet(z.enum([...ACQUISITION_CHANNELS, CONTACT_CHANNEL_NONE])),
  /**
   * Consentement (ADR 008) : états calculés `valid`, `unknown`, `unsubscribed`, `unreachable`, OU entre valeurs.
   * Clé absente d'un Segment enregistré avant la Phase 3 = `[]` (aucun filtre), sans migration de données.
   */
  marketing: facet(z.enum(MARKETING_STATES)),
  /** Au moins une de ces étiquettes (combinable avec `noTag` : OU). */
  tagIds: facet(uuidSchema),
  /** Contacts sans aucune étiquette. */
  noTag: z.boolean().default(false),
  /** Créés à partir de ce jour (inclus), AAAA-MM-JJ, fuseau Europe/Paris. */
  createdFrom: dateSchema.nullable().default(null),
  /**
   * Créés depuis moins de N jours (durée glissante, entier 1 à 3650) : équivaut à `createdFrom` = aujourd'hui
   * (Europe/Paris) moins N jours. Exclusif avec `createdFrom`, qui l'emporte si les deux sont fournis.
   */
  createdWithinDays: withinDaysSchema.nullable().default(null),
  /** Créés jusqu'à ce jour (inclus), AAAA-MM-JJ, fuseau Europe/Paris. */
  createdTo: dateSchema.nullable().default(null),
});
export type ContactFilters = z.output<typeof contactFiltersSchema>;
export type ContactFiltersInput = z.input<typeof contactFiltersSchema>;

export const contactListQuerySchema = contactFiltersSchema.extend({
  sort: z.enum(CONTACT_SORTS).default("created"),
  dir: z.enum(CONTACT_SORT_DIRECTIONS).default("desc"),
  page: z.number().int().min(1).max(MAX_PAGE).default(1),
});
export type ContactListQuery = z.output<typeof contactListQuerySchema>;
export type ContactSort = ContactListQuery["sort"];
export type ContactSortDirection = ContactListQuery["dir"];

/** Requête par défaut : aucun filtre, création décroissante, page 1. */
export const DEFAULT_CONTACT_LIST_QUERY: ContactListQuery = contactListQuerySchema.parse({});

/* -------------------------------------------------------------------------- */
/* URL <-> requête                                                            */
/* -------------------------------------------------------------------------- */

type SearchParamsInput = URLSearchParams | Record<string, string | string[] | undefined>;

function valuesOf(input: SearchParamsInput, key: string): string[] {
  if (input instanceof URLSearchParams) return input.getAll(key);
  const value = input[key];
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/** Valeurs valides d'une facette : doublons et valeurs invalides ignorés, nombre borné. */
function validValues<T>(raw: string[], schema: z.ZodType<T>): T[] {
  const result: T[] = [];
  for (const value of raw) {
    const parsed = schema.safeParse(value);
    if (parsed.success && !result.includes(parsed.data)) result.push(parsed.data);
    if (result.length >= CONTACT_FACET_MAX_VALUES) break;
  }
  return result;
}

function firstValid<T>(raw: string[], schema: z.ZodType<T>): T | undefined {
  for (const value of raw) {
    const parsed = schema.safeParse(value);
    if (parsed.success) return parsed.data;
  }
  return undefined;
}

/** Retire les caractères de contrôle (dont NUL, refusé par PostgreSQL) et tronque à la longueur maximale. */
function cleanSearch(raw: string | undefined): string {
  // biome-ignore lint/suspicious/noControlCharactersInRegex: suppression volontaire des caractères de contrôle
  const cleaned = (raw ?? "").replace(/[\u0000-\u001f\u007f]/g, " ");
  return cleaned.trim().slice(0, CONTACT_SEARCH_MAX_LENGTH).trim();
}

/**
 * Lit les paramètres d'URL de la Liste. Tolérant : une valeur invalide est ignorée (jamais d'exception).
 * Paramètres : q, type, stage, source, channel (répétable ; `channel=none` = Non attribué), tag (répétables ; `tag=none` = sans étiquette), from, to (AAAA-MM-JJ), within (jours, ignoré si `from` est présent),
 * consent (répétable : valid|unknown|unsubscribed|unreachable), sort (created|name), dir (asc|desc), page.
 */
export function parseContactListQuery(input: SearchParamsInput): ContactListQuery {
  const rawTags = valuesOf(input, "tag");
  const pageValue = Number(valuesOf(input, "page")[0]);
  const createdFrom = firstValid(valuesOf(input, "from"), dateSchema) ?? null;
  const withinRaw = valuesOf(input, "within")[0];
  const withinValue = withinRaw !== undefined && /^\d+$/.test(withinRaw) ? Number(withinRaw) : Number.NaN;
  const createdWithinDays = withinDaysSchema.safeParse(withinValue).success && !createdFrom ? withinValue : null;

  return {
    q: cleanSearch(valuesOf(input, "q")[0]),
    types: validValues(valuesOf(input, "type"), z.enum(CONTACT_TYPES)),
    stageIds: validValues(valuesOf(input, "stage"), uuidSchema),
    sourceIds: validValues(valuesOf(input, "source"), uuidSchema),
    channels: validValues(valuesOf(input, "channel"), z.enum([...ACQUISITION_CHANNELS, CONTACT_CHANNEL_NONE])),
    marketing: validValues(valuesOf(input, "consent"), z.enum(MARKETING_STATES)),
    tagIds: validValues(rawTags, uuidSchema),
    noTag: rawTags.includes(CONTACT_TAG_NONE),
    createdFrom,
    createdWithinDays,
    createdTo: firstValid(valuesOf(input, "to"), dateSchema) ?? null,
    sort: firstValid(valuesOf(input, "sort"), z.enum(CONTACT_SORTS)) ?? DEFAULT_CONTACT_LIST_QUERY.sort,
    dir: firstValid(valuesOf(input, "dir"), z.enum(CONTACT_SORT_DIRECTIONS)) ?? DEFAULT_CONTACT_LIST_QUERY.dir,
    page: Number.isInteger(pageValue) && pageValue >= 1 && pageValue <= MAX_PAGE ? pageValue : 1,
  };
}

/** Inverse de `parseContactListQuery` : seules les valeurs différentes des défauts sont écrites. */
export function serializeContactListQuery(query: ContactListQuery): URLSearchParams {
  const params = new URLSearchParams();
  if (query.q) params.set("q", query.q);
  for (const type of query.types) params.append("type", type);
  for (const id of query.stageIds) params.append("stage", id);
  for (const id of query.sourceIds) params.append("source", id);
  for (const channel of query.channels) params.append("channel", channel);
  for (const state of query.marketing) params.append("consent", state);
  for (const id of query.tagIds) params.append("tag", id);
  if (query.noTag) params.append("tag", CONTACT_TAG_NONE);
  if (query.createdFrom) params.set("from", query.createdFrom);
  if (query.createdWithinDays && !query.createdFrom) params.set("within", String(query.createdWithinDays));
  if (query.createdTo) params.set("to", query.createdTo);
  if (query.sort !== DEFAULT_CONTACT_LIST_QUERY.sort) params.set("sort", query.sort);
  if (query.dir !== DEFAULT_CONTACT_LIST_QUERY.dir) params.set("dir", query.dir);
  if (query.page > 1) params.set("page", String(query.page));
  return params;
}

/** Vrai si au moins un filtre est actif (hors tri et page). */
export function hasActiveContactFilters(filters: ContactFilters): boolean {
  return (
    filters.q !== "" ||
    filters.types.length > 0 ||
    filters.stageIds.length > 0 ||
    filters.sourceIds.length > 0 ||
    filters.channels.length > 0 ||
    filters.marketing.length > 0 ||
    filters.tagIds.length > 0 ||
    filters.noTag ||
    filters.createdFrom !== null ||
    filters.createdWithinDays !== null ||
    filters.createdTo !== null
  );
}
