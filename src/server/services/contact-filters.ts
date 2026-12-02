import { and, asc, desc, eq, exists, inArray, isNull, notExists, or, type SQL, sql } from "drizzle-orm";

import { contacts, contactTags } from "@/db/schema";
import { db } from "@/lib/db";
import { CONTACT_CHANNEL_NONE, type ContactFilters, type ContactListQuery } from "@/server/schemas/contact-filters";
import { marketingStateSql } from "@/server/services/marketing-eligibility";
import type { WorkspaceContext } from "@/server/services/workspace-context";

/** Nombre maximal de mots pris en compte dans une recherche. */
const SEARCH_MAX_WORDS = 10;

/**
 * Pliage des accents sans extension PostgreSQL (`unaccent`) : la même table sert côté JavaScript (saisie)
 * et côté SQL (`translate`). Les caractères de la liste « FROM » sont remplacés par leur équivalent de « TO »
 * (en minuscules), le reste est mis en minuscules par `lower()` / `toLowerCase()`.
 */
export const ACCENT_FROM = "àáâãäåçèéêëìíîïñòóôõöùúûüýÿÀÁÂÃÄÅÇÈÉÊËÌÍÎÏÑÒÓÔÕÖÙÚÛÜÝ";
export const ACCENT_TO = "aaaaaaceeeeiiiinooooouuuuyyaaaaaaceeeeiiiinooooouuuuy";

const ACCENT_MAP = new Map<string, string>(
  [...ACCENT_FROM].map((char, index) => [char, [...ACCENT_TO][index] ?? char]),
);

/** Minuscules sans accents, identique au traitement SQL de `foldedColumn`. */
export function foldSearchText(value: string): string {
  return [...value]
    .map((char) => ACCENT_MAP.get(char) ?? char)
    .join("")
    .toLowerCase();
}

/** Échappe `\`, `%` et `_` pour un motif LIKE (la saisie est toujours un texte littéral). */
export function escapeLikePattern(value: string): string {
  return value.replace(/[\\%_]/g, (char) => `\\${char}`);
}

/** Mots de la recherche, déjà pliés, au plus `SEARCH_MAX_WORDS`. */
export function searchWords(query: string): string[] {
  return foldSearchText(query).split(/\s+/).filter(Boolean).slice(0, SEARCH_MAX_WORDS);
}

function foldedColumn(column: SQL | typeof contacts.firstName | typeof contacts.lastName | typeof contacts.email): SQL {
  return sql`lower(translate(coalesce(${column}, ''), ${ACCENT_FROM}, ${ACCENT_TO}))`;
}

/** Début du jour AAAA-MM-JJ (+ `dayOffset` jours) à Paris, comparable à `created_at` (index utilisable). */
function startOfParisDay(date: string, dayOffset = 0): SQL {
  return sql`((${date}::date + ${dayOffset}::int)::timestamp at time zone 'Europe/Paris')`;
}

/** Début du jour courant à Paris moins `days` jours (durée glissante). */
function startOfParisDayMinus(days: number): SQL {
  return sql`((((now() at time zone 'Europe/Paris')::date - ${days}::int))::timestamp at time zone 'Europe/Paris')`;
}

/**
 * Clause WHERE des filtres, TOUJOURS bornée au workspace du contexte. Les identifiants d'étapes, d'origines
 * et d'étiquettes reçus ne sont que des filtres : celui d'un autre workspace ne correspond à rien.
 * Utilisée par la liste, l'export et les actions groupées.
 */
export function buildContactFilterCondition(ctx: WorkspaceContext, filters: ContactFilters): SQL {
  const conditions: (SQL | undefined)[] = [eq(contacts.workspaceId, ctx.workspaceId)];

  for (const word of searchWords(filters.q)) {
    const pattern = `%${escapeLikePattern(word)}%`;
    conditions.push(
      or(
        sql`${foldedColumn(contacts.firstName)} like ${pattern} escape '\\'`,
        sql`${foldedColumn(contacts.lastName)} like ${pattern} escape '\\'`,
        sql`${foldedColumn(contacts.email)} like ${pattern} escape '\\'`,
      ),
    );
  }

  if (filters.types.length > 0) conditions.push(inArray(contacts.type, filters.types));
  if (filters.stageIds.length > 0) conditions.push(inArray(contacts.pipelineStageId, filters.stageIds));
  if (filters.sourceIds.length > 0) conditions.push(inArray(contacts.sourceId, filters.sourceIds));

  // Canal : OU entre valeurs ; « none » = canal NULL (Non attribué). Index (workspace_id, acquisition_channel, created_at).
  if (filters.channels.length > 0) {
    const codes = filters.channels.filter((channel) => channel !== CONTACT_CHANNEL_NONE);
    conditions.push(
      or(
        codes.length > 0 ? inArray(contacts.acquisitionChannel, codes) : undefined,
        filters.channels.includes(CONTACT_CHANNEL_NONE) ? isNull(contacts.acquisitionChannel) : undefined,
      ),
    );
  }

  // Consentement : même expression SQL que la règle d'éligibilité (un seul endroit, test de parité)
  if (filters.marketing.length > 0) conditions.push(inArray(marketingStateSql(), filters.marketing));

  const linkedTo = (tagIds: string[]) =>
    db
      .select({ one: sql`1` })
      .from(contactTags)
      .where(
        and(
          eq(contactTags.workspaceId, ctx.workspaceId),
          eq(contactTags.contactId, contacts.id),
          tagIds.length > 0 ? inArray(contactTags.tagId, tagIds) : undefined,
        ),
      );
  if (filters.tagIds.length > 0 || filters.noTag) {
    conditions.push(
      or(
        filters.tagIds.length > 0 ? exists(linkedTo(filters.tagIds)) : undefined,
        filters.noTag ? notExists(linkedTo([])) : undefined,
      ),
    );
  }

  // `createdFrom` l'emporte sur la durée glissante (les deux sont exclusifs)
  if (filters.createdFrom) conditions.push(sql`${contacts.createdAt} >= ${startOfParisDay(filters.createdFrom)}`);
  else if (filters.createdWithinDays) {
    conditions.push(sql`${contacts.createdAt} >= ${startOfParisDayMinus(filters.createdWithinDays)}`);
  }
  if (filters.createdTo) {
    conditions.push(sql`${contacts.createdAt} < ${startOfParisDay(filters.createdTo, 1)}`);
  }

  return and(...conditions) ?? eq(contacts.workspaceId, ctx.workspaceId);
}

/**
 * Tri de la liste, toujours terminé par l'identifiant (ordre total, pagination stable).
 * « name » : nom, prénom, valeurs nulles en dernier quel que soit le sens.
 */
export function buildContactOrderBy(query: Pick<ContactListQuery, "sort" | "dir">): SQL[] {
  const direction = query.dir === "asc" ? asc : desc;
  if (query.sort === "name") {
    const suffix = query.dir === "asc" ? sql`asc nulls last` : sql`desc nulls last`;
    return [sql`${contacts.lastName} ${suffix}`, sql`${contacts.firstName} ${suffix}`, direction(contacts.id)];
  }
  return [direction(contacts.createdAt), direction(contacts.id)];
}
