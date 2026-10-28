import { and, desc, eq, inArray, type SQL } from "drizzle-orm";

import { CONTACT_TYPES, type ContactType } from "@/db/constants";
import { contacts, pipelineStages, sources } from "@/db/schema";
import { db } from "@/lib/db";
import { CONTACT_TYPE_LABELS } from "@/lib/labels";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import { type ContactsExport, EXPORT_MAX_ROWS, type ExportContactsData } from "@/server/schemas/contact-import";
import { buildContactFilterCondition } from "@/server/services/contact-filters";
import { listTagsForContacts } from "@/server/services/contacts";
import type { WorkspaceContext } from "@/server/services/workspace-context";

/** BOM UTF-8 : Excel (français) reconnaît ainsi l'encodage et conserve les accents. */
const UTF8_BOM = "﻿";
const SEPARATOR = ";";
const LINE_BREAK = "\r\n";

export const EXPORT_HEADERS = [
  "Prénom",
  "Nom",
  "E-mail",
  "Téléphone",
  "Type",
  "Étape",
  "Origine",
  "Étiquettes",
  "Score",
  "Créé le",
] as const;

/** Débuts de cellule interprétés comme une formule par les tableurs. */
const FORMULA_TRIGGERS = ["=", "+", "-", "@", "\t", "\r"];

/**
 * Neutralise l'injection de formule : une valeur commençant par = + - @ tabulation ou retour chariot
 * est préfixée d'une apostrophe (le tableur l'affiche comme du texte).
 */
export function neutralizeFormula(value: string): string {
  return FORMULA_TRIGGERS.some((trigger) => value.startsWith(trigger)) ? `'${value}` : value;
}

/** Échappement RFC 4180 : guillemets doublés, champ entouré de guillemets s'il contient séparateur, guillemet ou saut de ligne. */
export function escapeCsvField(value: string): string {
  return /[";,\r\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;
}

/** Cellule de texte : neutralisation des formules PUIS échappement CSV. */
export function csvTextCell(value: string | null): string {
  return escapeCsvField(neutralizeFormula(value ?? ""));
}

export function buildCsv(rows: readonly (readonly string[])[]): string {
  const lines = [EXPORT_HEADERS.join(SEPARATOR), ...rows.map((row) => row.join(SEPARATOR))];
  return `${UTF8_BOM}${lines.join(LINE_BREAK)}${LINE_BREAK}`;
}

function formatDate(date: Date): string {
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone: "Europe/Paris",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(date);
}

function typeLabel(value: string): string {
  const type: ContactType | undefined = CONTACT_TYPES.find((candidate) => candidate === value);
  return type ? CONTACT_TYPE_LABELS[type] : value;
}

/** Clause WHERE de l'export : la sélection, les résultats d'un filtre, ou tout le workspace. */
function exportCondition(ctx: WorkspaceContext, input: ExportContactsData): SQL {
  if (input.filter) return buildContactFilterCondition(ctx, input.filter);
  const inWorkspace = eq(contacts.workspaceId, ctx.workspaceId);
  return input.ids ? (and(inWorkspace, inArray(contacts.id, input.ids)) ?? inWorkspace) : inWorkspace;
}

/**
 * Export CSV des contacts du workspace (au plus `EXPORT_MAX_ROWS`). `ids` = la sélection, `filter` = les résultats
 * d'un filtre, aucun des deux = tous ; les identifiants d'un autre workspace sont ignorés silencieusement
 * (filtre `workspaceId` dans la requête elle-même).
 */
export async function exportContacts(
  ctx: WorkspaceContext,
  input: ExportContactsData,
): Promise<Result<ContactsExport>> {
  try {
    const rows = await db
      .select({
        id: contacts.id,
        firstName: contacts.firstName,
        lastName: contacts.lastName,
        email: contacts.email,
        phone: contacts.phone,
        type: contacts.type,
        stageName: pipelineStages.name,
        sourceName: sources.name,
        leadScore: contacts.leadScore,
        createdAt: contacts.createdAt,
      })
      .from(contacts)
      .leftJoin(
        pipelineStages,
        and(eq(pipelineStages.workspaceId, contacts.workspaceId), eq(pipelineStages.id, contacts.pipelineStageId)),
      )
      .leftJoin(sources, and(eq(sources.workspaceId, contacts.workspaceId), eq(sources.id, contacts.sourceId)))
      .where(exportCondition(ctx, input))
      .orderBy(desc(contacts.createdAt), desc(contacts.id))
      .limit(EXPORT_MAX_ROWS + 1);

    const hasMoreRows = rows.length > EXPORT_MAX_ROWS;
    const exported = hasMoreRows ? rows.slice(0, EXPORT_MAX_ROWS) : rows;
    const tagsByContact = await listTagsForContacts(
      ctx,
      exported.map((row) => row.id),
    );

    const csv = buildCsv(
      exported.map((row) => [
        csvTextCell(row.firstName),
        csvTextCell(row.lastName),
        csvTextCell(row.email),
        csvTextCell(row.phone),
        csvTextCell(typeLabel(row.type)),
        csvTextCell(row.stageName),
        csvTextCell(row.sourceName),
        csvTextCell((tagsByContact.get(row.id) ?? []).map((tag) => tag.name).join(", ")),
        String(row.leadScore),
        formatDate(row.createdAt),
      ]),
    );

    log("info", "contact.exported", { workspaceId: ctx.workspaceId, userId: ctx.userId, count: exported.length });
    return ok({ csv, count: exported.length, hasMoreRows });
  } catch (e) {
    log("error", "contact.export_failed", {
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return fail("INTERNAL");
  }
}
