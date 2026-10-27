"use server";

import type { Result } from "@/lib/result";
import { runAction } from "@/server/actions/run-action";
import {
  type ContactsExport,
  exportContactsSchema,
  type ImportBatchReport,
  importContactsBatchSchema,
  type StartedImport,
  startContactImportSchema,
} from "@/server/schemas/contact-import";
import { exportContacts } from "@/server/services/contact-export";
import { importContactsBatch, startContactImport } from "@/server/services/contact-import";

const REVALIDATED_PATHS = ["/contacts", "/parcours"] as const;

/** Entrée : `{ fileName: string }`. Crée l'Origine « Import manuel du JJ/MM/AAAA HH:mm ». Rôle : editor. */
export async function startContactImportAction(input: unknown): Promise<Result<StartedImport>> {
  return runAction(
    input,
    startContactImportSchema,
    "write",
    (ctx, data) => startContactImport(ctx, data),
    REVALIDATED_PATHS,
  );
}

/** Entrée : `{ sourceId: uuid, rows: { line, email, firstName?, lastName?, phone? }[] }` (1 à 500 lignes). Rôle : editor. */
export async function importContactsBatchAction(input: unknown): Promise<Result<ImportBatchReport>> {
  return runAction(
    input,
    importContactsBatchSchema,
    "write",
    (ctx, data) => importContactsBatch(ctx, data),
    REVALIDATED_PATHS,
  );
}

/** Entrée : `{ ids?: uuid[] }` (absent = tous les contacts du workspace). Lecture seule : viewer autorisé. */
export async function exportContactsAction(input: unknown): Promise<Result<ContactsExport>> {
  return runAction(input, exportContactsSchema, "read", (ctx, data) => exportContacts(ctx, data));
}
