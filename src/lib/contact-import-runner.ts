import { chunkRows, emptyReport, mergeReports } from "@/lib/contact-import-file";
import type { Result, ResultErrorCode } from "@/lib/result";
import {
  IMPORT_BATCH_MAX_ROWS,
  type ImportBatchReport,
  type ImportRowInput,
  type StartedImport,
} from "@/server/schemas/contact-import";

/** Orchestration de l'import par lots : séquentielle, reprenable, sans aucune dépendance à React ni au réseau. */

export type ImportRunnerDeps = {
  startImport: (input: { fileName: string }) => Promise<Result<StartedImport>>;
  importBatch: (input: { sourceId: string; rows: ImportRowInput[] }) => Promise<Result<ImportBatchReport>>;
};

export type ImportProgress = {
  completedBatches: number;
  totalBatches: number;
  /** Rapport cumulé des lots déjà traités (sans les lignes rejetées côté client). */
  report: ImportBatchReport;
};

export type ImportFailure = {
  /** `NETWORK` : la requête n'a pas abouti (coupure, serveur injoignable). */
  code: ResultErrorCode | "NETWORK";
  message: string;
};

export type ImportRunOutcome = {
  status: "completed" | "failed";
  sourceId: string | null;
  completedBatches: number;
  totalBatches: number;
  report: ImportBatchReport;
  failure?: ImportFailure;
};

export type ImportRunOptions = {
  fileName: string;
  rows: ImportRowInput[];
  deps: ImportRunnerDeps;
  onProgress?: (progress: ImportProgress) => void;
  batchSize?: number;
  /** Reprise après une interruption : même origine, rapport et lots déjà traités conservés. */
  resume?: { sourceId: string; completedBatches: number; report: ImportBatchReport };
};

const NETWORK_MESSAGE = "La connexion avec le serveur a été interrompue.";

/** Message d'erreur affiché pour un échec renvoyé par une Server Action. */
export function describeFailure(code: ResultErrorCode | "NETWORK" | undefined, fallback?: string): string {
  switch (code) {
    case "NO_STAGE":
      return "Créez d'abord une étape dans les paramètres : les contacts importés sont placés dans la première étape du parcours commercial.";
    case "FORBIDDEN":
      return "Votre rôle ne permet pas d'importer des contacts. Demandez à un administrateur ou à un éditeur.";
    case "UNAUTHORIZED":
      return "Votre session a expiré. Reconnectez-vous puis reprenez l'import.";
    case "VALIDATION":
      return "Le serveur a refusé les données envoyées. Vérifiez le fichier et l'association des colonnes.";
    case "NETWORK":
      return NETWORK_MESSAGE;
    default:
      return fallback && fallback !== "Erreur serveur"
        ? fallback
        : "Une erreur est survenue sur le serveur. Les lots déjà traités sont conservés.";
  }
}

/**
 * Envoie les lignes lot par lot, strictement l'un après l'autre. S'arrête au premier échec en conservant le rapport
 * des lots déjà enregistrés : relancer le même fichier ne crée que le reste (les doublons sont ignorés par le serveur).
 */
export async function runContactImport(options: ImportRunOptions): Promise<ImportRunOutcome> {
  const { fileName, rows, deps, onProgress, batchSize = IMPORT_BATCH_MAX_ROWS, resume } = options;
  const batches = chunkRows(rows, batchSize);
  const totalBatches = batches.length;

  let sourceId = resume?.sourceId ?? null;
  let completedBatches = resume?.completedBatches ?? 0;
  let report = resume?.report ?? emptyReport();

  const failed = (failure: ImportFailure): ImportRunOutcome => ({
    status: "failed",
    sourceId,
    completedBatches,
    totalBatches,
    report,
    failure,
  });

  if (totalBatches === 0) return { status: "completed", sourceId, completedBatches, totalBatches, report };

  if (sourceId === null) {
    let started: Result<StartedImport>;
    try {
      started = await deps.startImport({ fileName });
    } catch {
      return failed({ code: "NETWORK", message: describeFailure("NETWORK") });
    }
    if (!started.success)
      return failed({ code: started.code ?? "INTERNAL", message: describeFailure(started.code, started.error) });
    sourceId = started.data.sourceId;
  }

  onProgress?.({ completedBatches, totalBatches, report });

  for (let index = completedBatches; index < totalBatches; index++) {
    const batch = batches[index];
    if (!batch) break;
    let result: Result<ImportBatchReport>;
    try {
      result = await deps.importBatch({ sourceId, rows: batch });
    } catch {
      return failed({ code: "NETWORK", message: describeFailure("NETWORK") });
    }
    if (!result.success)
      return failed({ code: result.code ?? "INTERNAL", message: describeFailure(result.code, result.error) });
    report = mergeReports(report, result.data);
    completedBatches = index + 1;
    onProgress?.({ completedBatches, totalBatches, report });
  }

  return { status: "completed", sourceId, completedBatches, totalBatches, report };
}
