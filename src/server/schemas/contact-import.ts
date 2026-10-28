import { z } from "zod";

import { contactFiltersSchema } from "@/server/schemas/contact-filters";
import { emailSchema, firstNameSchema, lastNameSchema, phoneSchema } from "@/server/schemas/contacts";

/** Taille maximale d'un lot d'import (spec Phase 1 §5.1). */
export const IMPORT_BATCH_MAX_ROWS = 500;
/** Nombre maximal de contacts d'un export (spec Phase 1 §6). */
export const EXPORT_MAX_ROWS = 5000;

const MAX_FILE_NAME_LENGTH = 255;

export const startContactImportSchema = z.object({
  fileName: z.string("Nom de fichier invalide").trim().min(1, "Nom de fichier invalide").max(MAX_FILE_NAME_LENGTH),
});
export type StartContactImportInput = z.input<typeof startContactImportSchema>;

/**
 * Enveloppe d'un lot : seul le numéro de ligne d'origine est exigé ici (sans lui, le rapport serait inexploitable).
 * Le contenu de chaque ligne est validé ligne par ligne (`importRowSchema`) pour qu'une ligne invalide
 * n'interrompe jamais le lot.
 */
export const importContactsBatchSchema = z.object({
  sourceId: z.uuid("Identifiant invalide"),
  rows: z
    .array(z.looseObject({ line: z.number().int().min(1).max(10_000_000) }))
    .min(1, "Lot vide")
    .max(IMPORT_BATCH_MAX_ROWS, `Un lot contient au plus ${IMPORT_BATCH_MAX_ROWS} lignes`),
});
export type ImportContactsBatchInput = z.input<typeof importContactsBatchSchema>;

/** Ligne de données envoyée par le client (`line` = numéro dans le fichier d'origine). */
export type ImportRowInput = {
  line: number;
  email: string;
  firstName?: string;
  lastName?: string;
  phone?: string;
};

/** Revalidation complète d'une ligne : e-mail normalisé et valide, longueurs maximales. */
export const importRowSchema = z.object({
  line: z.number().int().min(1),
  email: emailSchema,
  firstName: firstNameSchema.optional().transform((value) => value ?? null),
  lastName: lastNameSchema.optional().transform((value) => value ?? null),
  phone: phoneSchema.optional().transform((value) => value ?? null),
});
export type ImportRowData = z.output<typeof importRowSchema>;

export const exportContactsSchema = z
  .object({
    /** Sélection ; absent = tous les contacts du workspace. Les identifiants étrangers sont ignorés. */
    ids: z.array(z.uuid("Identifiant invalide")).min(1, "Sélection vide").max(EXPORT_MAX_ROWS).optional(),
    /** Résultats d'un filtre (mêmes filtres que la Liste, sans tri ni page). Exclusif avec `ids`. */
    filter: contactFiltersSchema.optional(),
  })
  .refine((data) => !(data.ids && data.filter), "Sélection et filtre sont exclusifs");
export type ExportContactsInput = z.input<typeof exportContactsSchema>;
export type ExportContactsData = z.output<typeof exportContactsSchema>;

export type ImportRowError = { line: number; reason: string };

export type ImportBatchReport = {
  created: number;
  duplicates: number;
  errors: ImportRowError[];
};

export type StartedImport = { sourceId: string; sourceName: string };

export type ContactsExport = {
  /** CSV complet (BOM UTF-8 inclus), séparateur « ; ». */
  csv: string;
  /** Nombre de contacts exportés. */
  count: number;
  /** Vrai si le workspace dépasse `EXPORT_MAX_ROWS` et que l'export est tronqué. */
  hasMoreRows: boolean;
};
