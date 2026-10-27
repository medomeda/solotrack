import Papa from "papaparse";

import { IMPORT_BATCH_MAX_ROWS, type ImportBatchReport, type ImportRowInput } from "@/server/schemas/contact-import";

/** Logique pure de l'import CSV côté client : lecture du fichier, association des colonnes, lots et rapport. */

/** Taille maximale acceptée pour un fichier d'import (10 Mo, largement au-dessus de 5 000 lignes). */
export const IMPORT_MAX_FILE_BYTES = 10 * 1024 * 1024;
export const PREVIEW_ROW_COUNT = 5;

const UTF8_BOM = "﻿";
const REPLACEMENT_CHARACTER = "�";
const EMAIL_MAX_LENGTH = 254;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Caractères de contrôle (hors tabulation, retours chariot et saut de ligne) : signe d'un fichier binaire
// biome-ignore lint/suspicious/noControlCharactersInRegex: détection volontaire d'un fichier binaire
const BINARY_PATTERN = /[\u0000-\u0008\u000E-\u001F]/;

/* ------------------------------------------------------------------ */
/* Encodage                                                           */
/* ------------------------------------------------------------------ */

export type DecodedText = { text: string; encoding: "utf-8" | "windows-1252" };

/** UTF-8 par défaut ; repli sur Windows-1252 (Excel français) si des caractères de remplacement apparaissent. */
export function decodeImportBuffer(buffer: ArrayBuffer): DecodedText {
  const utf8 = new TextDecoder("utf-8").decode(buffer);
  if (!utf8.includes(REPLACEMENT_CHARACTER)) return { text: stripBom(utf8), encoding: "utf-8" };
  return { text: stripBom(new TextDecoder("windows-1252").decode(buffer)), encoding: "windows-1252" };
}

function stripBom(text: string): string {
  return text.startsWith(UTF8_BOM) ? text.slice(1) : text;
}

/* ------------------------------------------------------------------ */
/* Lecture du CSV                                                     */
/* ------------------------------------------------------------------ */

export type ImportFileErrorCode = "EMPTY" | "NOT_CSV" | "HEADERS_ONLY" | "TOO_LARGE" | "MALFORMED";

export const IMPORT_FILE_ERROR_MESSAGES: Record<ImportFileErrorCode, string> = {
  EMPTY: "Le fichier est vide. Choisissez un fichier CSV contenant au moins une ligne de contacts.",
  NOT_CSV:
    "Ce fichier n'est pas un fichier CSV lisible. Exportez votre tableur au format « CSV (séparateur : point-virgule) » puis réessayez.",
  HEADERS_ONLY:
    "Le fichier ne contient que la ligne d'en-têtes et aucun contact. Ajoutez des lignes de données puis réessayez.",
  TOO_LARGE: "Le fichier dépasse 10 Mo. Découpez-le en plusieurs fichiers puis importez-les un par un.",
  MALFORMED:
    "Le fichier est mal formé (guillemets non fermés). Vérifiez-le dans votre tableur, puis exportez-le de nouveau.",
};

/** Ligne de données : `line` = numéro d'enregistrement dans le fichier (en-tête = 1, première donnée = 2). */
export type ParsedRow = { line: number; cells: string[] };

export type ParsedCsv = {
  headers: string[];
  rows: ParsedRow[];
  delimiter: string;
  encoding: DecodedText["encoding"];
};

export type ParseCsvResult = ({ ok: true } & ParsedCsv) | { ok: false; code: ImportFileErrorCode };

/**
 * Analyse un texte CSV (séparateur virgule, point-virgule ou tabulation détecté, guillemets, retours à la ligne
 * dans les cellules). Les lignes vides sont ignorées mais comptées dans la numérotation.
 */
export function parseCsvText(rawText: string, encoding: DecodedText["encoding"] = "utf-8"): ParseCsvResult {
  const text = stripBom(rawText);
  if (text.trim() === "") return { ok: false, code: "EMPTY" };
  if (BINARY_PATTERN.test(text)) return { ok: false, code: "NOT_CSV" };

  const parsed = Papa.parse<string[]>(text, { delimiter: detectDelimiter(text), skipEmptyLines: false });
  if (parsed.errors.some((error) => error.type === "Quotes")) return { ok: false, code: "MALFORMED" };

  const records = parsed.data.map((cells) => cells.map((cell) => cell.trim()));
  const headerIndex = records.findIndex(isNonEmptyRecord);
  if (headerIndex === -1) return { ok: false, code: "EMPTY" };

  // Les lignes vides avant l'en-tête décalent la numérotation : on garde le numéro réel du fichier.
  const headers = records[headerIndex] ?? [];
  const rows: ParsedRow[] = [];
  records.forEach((cells, index) => {
    if (index > headerIndex && isNonEmptyRecord(cells)) rows.push({ line: index + 1, cells });
  });
  if (rows.length === 0) return { ok: false, code: "HEADERS_ONLY" };

  return { ok: true, headers, rows, delimiter: parsed.meta.delimiter, encoding };
}

const CANDIDATE_DELIMITERS = [";", ",", "\t"] as const;

/**
 * Séparateur le plus fréquent (hors guillemets) dans la première ligne non vide, qui est l'en-tête.
 * Plus fiable que la détection de Papa Parse sur un fichier de quelques lignes ; virgule par défaut.
 */
export function detectDelimiter(text: string): string {
  const counts = new Map<string, number>(CANDIDATE_DELIMITERS.map((delimiter) => [delimiter, 0]));
  let isQuoted = false;
  let hasContent = false;
  for (const char of text) {
    if (char === '"') isQuoted = !isQuoted;
    if (isQuoted) continue;
    if (char === "\n" || char === "\r") {
      if (hasContent) break;
      continue;
    }
    if (char.trim() !== "") hasContent = true;
    const count = counts.get(char);
    if (count !== undefined) counts.set(char, count + 1);
  }
  let best = ",";
  let bestCount = 0;
  for (const delimiter of CANDIDATE_DELIMITERS) {
    const count = counts.get(delimiter) ?? 0;
    if (count > bestCount) {
      best = delimiter;
      bestCount = count;
    }
  }
  return best;
}

function isNonEmptyRecord(cells: string[]): boolean {
  return cells.some((cell) => cell !== "");
}

/** Lecture complète d'un fichier déposé : taille, encodage, analyse. */
export async function readImportFile(file: File): Promise<ParseCsvResult> {
  if (file.size === 0) return { ok: false, code: "EMPTY" };
  if (file.size > IMPORT_MAX_FILE_BYTES) return { ok: false, code: "TOO_LARGE" };
  const { text, encoding } = decodeImportBuffer(await file.arrayBuffer());
  return parseCsvText(text, encoding);
}

/* ------------------------------------------------------------------ */
/* Association des colonnes                                           */
/* ------------------------------------------------------------------ */

export const IMPORT_FIELDS = ["email", "firstName", "lastName", "phone"] as const;
export type ImportField = (typeof IMPORT_FIELDS)[number];

export const IMPORT_FIELD_LABELS: Record<ImportField, string> = {
  email: "E-mail",
  firstName: "Prénom",
  lastName: "Nom",
  phone: "Téléphone",
};

/** Index de colonne associé à chaque champ, `null` = champ non importé. */
export type ColumnMapping = Record<ImportField, number | null>;

const HEADER_SYNONYMS: Record<ImportField, readonly string[]> = {
  email: ["email", "mail", "courriel", "emailaddress", "adresseemail", "adressemail", "adresseelectronique"],
  firstName: ["prenom", "firstname", "givenname", "forename"],
  lastName: ["nom", "nomdefamille", "lastname", "familyname", "surname"],
  phone: ["telephone", "tel", "phone", "phonenumber", "mobile", "portable", "numerodetelephone", "gsm"],
};

/** Minuscules, sans accents ni ponctuation ni espaces : « E-mail », « e mail » et « EMAIL » se valent. */
export function normalizeHeader(header: string): string {
  return header
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

/** Propose une association à partir des en-têtes ; une colonne n'est utilisée que pour un seul champ. */
export function suggestMapping(headers: string[]): ColumnMapping {
  const normalized = headers.map(normalizeHeader);
  const mapping: ColumnMapping = { email: null, firstName: null, lastName: null, phone: null };
  const used = new Set<number>();
  for (const field of IMPORT_FIELDS) {
    const index = normalized.findIndex((header, i) => !used.has(i) && HEADER_SYNONYMS[field].includes(header));
    if (index !== -1) {
      mapping[field] = index;
      used.add(index);
    }
  }
  return mapping;
}

/* ------------------------------------------------------------------ */
/* Lignes à envoyer                                                   */
/* ------------------------------------------------------------------ */

/** Validation d'e-mail pour le feedback immédiat (le serveur revalide). */
export function isValidEmail(value: string): boolean {
  const email = value.trim();
  return email.length > 0 && email.length <= EMAIL_MAX_LENGTH && EMAIL_PATTERN.test(email);
}

export type PreviewRow = {
  line: number;
  email: string;
  firstName: string;
  lastName: string;
  phone: string;
  isEmailValid: boolean;
};

export type MappedRows = {
  /** Lignes à envoyer au serveur. */
  valid: ImportRowInput[];
  /** Lignes rejetées avant envoi (e-mail manquant ou invalide). */
  rejected: { line: number; reason: string }[];
};

function readCell(cells: string[], index: number | null): string {
  return index === null ? "" : (cells[index] ?? "").trim();
}

export function mapRow(row: ParsedRow, mapping: ColumnMapping): PreviewRow {
  const email = readCell(row.cells, mapping.email);
  return {
    line: row.line,
    email,
    firstName: readCell(row.cells, mapping.firstName),
    lastName: readCell(row.cells, mapping.lastName),
    phone: readCell(row.cells, mapping.phone),
    isEmailValid: isValidEmail(email),
  };
}

export function buildPreview(rows: ParsedRow[], mapping: ColumnMapping, count = PREVIEW_ROW_COUNT): PreviewRow[] {
  return rows.slice(0, count).map((row) => mapRow(row, mapping));
}

/** Sépare les lignes envoyables des lignes rejetées d'emblée ; chaque ligne de données est dans l'un des deux groupes. */
export function mapRows(rows: ParsedRow[], mapping: ColumnMapping): MappedRows {
  const valid: ImportRowInput[] = [];
  const rejected: MappedRows["rejected"] = [];
  for (const row of rows) {
    const mapped = mapRow(row, mapping);
    if (!mapped.isEmailValid) {
      rejected.push({
        line: row.line,
        reason: mapped.email === "" ? "E-mail manquant" : "E-mail invalide",
      });
      continue;
    }
    const item: ImportRowInput = { line: row.line, email: mapped.email };
    if (mapped.firstName) item.firstName = mapped.firstName;
    if (mapped.lastName) item.lastName = mapped.lastName;
    if (mapped.phone) item.phone = mapped.phone;
    valid.push(item);
  }
  return { valid, rejected };
}

/* ------------------------------------------------------------------ */
/* Lots et rapport                                                    */
/* ------------------------------------------------------------------ */

export function chunkRows<T>(rows: readonly T[], size: number = IMPORT_BATCH_MAX_ROWS): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new RangeError("La taille de lot doit être un entier positif");
  const batches: T[][] = [];
  for (let start = 0; start < rows.length; start += size) batches.push(rows.slice(start, start + size));
  return batches;
}

export function emptyReport(): ImportBatchReport {
  return { created: 0, duplicates: 0, errors: [] };
}

/** Fusionne des rapports de lots ; les erreurs sont triées par numéro de ligne. */
export function mergeReports(...reports: ImportBatchReport[]): ImportBatchReport {
  const merged = emptyReport();
  for (const report of reports) {
    merged.created += report.created;
    merged.duplicates += report.duplicates;
    merged.errors.push(...report.errors);
  }
  merged.errors.sort((a, b) => a.line - b.line);
  return merged;
}

/** Nombre de lignes de données couvertes par un rapport : créés + doublons + erreurs. */
export function reportTotal(report: ImportBatchReport): number {
  return report.created + report.duplicates + report.errors.length;
}

/* ------------------------------------------------------------------ */
/* Export des erreurs en CSV                                          */
/* ------------------------------------------------------------------ */

const FORMULA_TRIGGERS = ["=", "+", "-", "@", "\t", "\r"];

/** Même protection que l'export serveur : une valeur pouvant être lue comme une formule est préfixée d'une apostrophe. */
export function neutralizeFormula(value: string): string {
  return FORMULA_TRIGGERS.some((trigger) => value.startsWith(trigger)) ? `'${value}` : value;
}

function escapeCell(value: string): string {
  const safe = neutralizeFormula(value);
  return /[";\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

/** CSV du détail des erreurs : BOM UTF-8, séparateur « ; », lignes en CRLF. */
export function buildErrorsCsv(errors: readonly { line: number; reason: string }[]): string {
  const lines = [["Ligne", "Motif"], ...errors.map((error) => [String(error.line), error.reason])];
  return `${UTF8_BOM}${lines.map((cells) => cells.map(escapeCell).join(";")).join("\r\n")}\r\n`;
}
