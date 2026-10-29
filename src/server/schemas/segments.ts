import { z } from "zod";

import { type ContactFilters, contactFiltersSchema, hasActiveContactFilters } from "@/server/schemas/contact-filters";

export const MAX_SEGMENT_NAME_LENGTH = 60;

const uuidSchema = z.uuid("Identifiant invalide");

/** Nom de Segment rogné, de 1 à 60 caractères (unicité à la casse près contrôlée par le service et l'index). */
export const segmentNameSchema = z
  .string("Le nom du Segment est obligatoire")
  .trim()
  .min(1, "Le nom du Segment est obligatoire")
  .max(MAX_SEGMENT_NAME_LENGTH, "Nom de Segment trop long (60 caractères au maximum)")
  .refine((value) => !value.includes("\0"), "Caractère non autorisé");

/** Un Segment enregistre des filtres (jamais le tri ni la page) ; `createdFrom` l'emporte sur la durée glissante. */
export function normalizeSegmentFilters(filters: ContactFilters): ContactFilters {
  return filters.createdFrom ? { ...filters, createdWithinDays: null } : filters;
}

/** Filtres d'un Segment à l'écriture : au moins un critère actif. */
export const segmentFiltersSchema = contactFiltersSchema
  .refine((filters) => hasActiveContactFilters(filters), "Aucun filtre actif")
  .transform(normalizeSegmentFilters);

export const createSegmentSchema = z.object({
  name: segmentNameSchema,
  filters: segmentFiltersSchema,
});
export type CreateSegmentData = z.output<typeof createSegmentSchema>;

export const renameSegmentSchema = z.object({ id: uuidSchema, name: segmentNameSchema });
export type RenameSegmentData = z.output<typeof renameSegmentSchema>;

export const updateSegmentFiltersSchema = z.object({ id: uuidSchema, filters: segmentFiltersSchema });
export type UpdateSegmentFiltersData = z.output<typeof updateSegmentFiltersSchema>;

export const segmentIdSchema = z.object({ id: uuidSchema });

/**
 * Lecture tolérante d'un `filters` stocké : chaque critère est validé séparément ; un critère inattendu est
 * remplacé par sa valeur par défaut et compté dans `invalidCount`. Ne lève jamais d'exception.
 */
export function parseStoredSegmentFilters(raw: unknown): { filters: ContactFilters; invalidCount: number } {
  const record: Record<string, unknown> =
    typeof raw === "object" && raw !== null && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const shape = contactFiltersSchema.shape;
  const result: Record<string, unknown> = {};
  let invalidCount = 0;

  for (const key of Object.keys(shape) as (keyof typeof shape)[]) {
    const value = record[key];
    const parsed = shape[key].safeParse(value);
    if (parsed.success) {
      result[key] = parsed.data;
    } else {
      result[key] = shape[key].parse(undefined);
      invalidCount += 1;
    }
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) invalidCount += 1;

  return { filters: normalizeSegmentFilters(contactFiltersSchema.parse(result)), invalidCount };
}

/** Segment prêt à afficher ou à appliquer : filtres effectifs (ids caducs retirés). */
export type SegmentSummary = {
  id: string;
  name: string;
  /** Filtres applicables : critères invalides et éléments supprimés retirés. */
  filters: ContactFilters;
  /** Critères ignorés (éléments supprimés ou valeurs illisibles) : à signaler à l'utilisateur. */
  ignoredCount: number;
  /** Effectif calculé à la volée ; null si non demandé. */
  contactCount: number | null;
  createdAt: string;
};
