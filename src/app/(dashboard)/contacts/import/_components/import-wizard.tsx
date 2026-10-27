"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import {
  buildPreview,
  type ColumnMapping,
  emptyReport,
  IMPORT_FILE_ERROR_MESSAGES,
  mapRows,
  mergeReports,
  type ParsedCsv,
  readImportFile,
  suggestMapping,
} from "@/lib/contact-import-file";
import {
  type ImportFailure,
  type ImportProgress as ImportProgressState,
  runContactImport,
} from "@/lib/contact-import-runner";
import { importContactsBatchAction, startContactImportAction } from "@/server/actions/import";
import type { ImportBatchReport } from "@/server/schemas/contact-import";

import { ImportFailureNotice } from "./import-failure";
import { getMappingProblem, ImportMappingStep } from "./import-mapping-step";
import { ImportPreviewStep } from "./import-preview-step";
import { ImportProgress } from "./import-progress";
import { ImportReport } from "./import-report";
import { ImportStepper } from "./import-stepper";
import { ImportUploadStep } from "./import-upload-step";

type Phase = "upload" | "mapping" | "preview" | "importing" | "done" | "failed";

type ResumePoint = { sourceId: string; completedBatches: number; report: ImportBatchReport };

const STEP_BY_PHASE: Record<Phase, number> = { upload: 0, mapping: 1, preview: 2, importing: 3, done: 3, failed: 3 };

const deps = { startImport: startContactImportAction, importBatch: importContactsBatchAction };

/** Assistant d'import CSV : fichier, colonnes, aperçu, import par lots, rapport. */
export function ImportWizard() {
  const [phase, setPhase] = useState<Phase>("upload");
  const [isReading, setIsReading] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);
  const [fileName, setFileName] = useState("");
  const [csv, setCsv] = useState<ParsedCsv | null>(null);
  const [mapping, setMapping] = useState<ColumnMapping>({ email: null, firstName: null, lastName: null, phone: null });
  const [progress, setProgress] = useState<ImportProgressState>({
    completedBatches: 0,
    totalBatches: 0,
    report: emptyReport(),
  });
  const [finalReport, setFinalReport] = useState<ImportBatchReport | null>(null);
  const [failure, setFailure] = useState<ImportFailure | null>(null);
  const [sourceName, setSourceName] = useState<string | null>(null);
  // Garde synchrone contre le double clic : l'état React n'est mis à jour qu'au rendu suivant
  const isRunningRef = useRef(false);
  const resumeRef = useRef<ResumePoint | null>(null);

  const mapped = useMemo(() => (csv ? mapRows(csv.rows, mapping) : null), [csv, mapping]);
  const preview = useMemo(() => (csv ? buildPreview(csv.rows, mapping) : []), [csv, mapping]);

  // Empêche la fermeture accidentelle de l'onglet pendant l'import
  useEffect(() => {
    if (phase !== "importing") return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [phase]);

  // Ramène le focus sur le résultat pour les lecteurs d'écran et la navigation clavier
  useEffect(() => {
    if (phase === "done") document.getElementById("import-report-title")?.focus();
  }, [phase]);

  const handleFile = useCallback(async (file: File) => {
    setIsReading(true);
    setFileError(null);
    try {
      const result = await readImportFile(file);
      if (!result.ok) {
        setFileError(IMPORT_FILE_ERROR_MESSAGES[result.code]);
        return;
      }
      setFileName(file.name);
      setCsv(result);
      setMapping(suggestMapping(result.headers));
      setPhase("mapping");
    } catch {
      setFileError(
        "Le fichier n'a pas pu être lu. Vérifiez qu'il n'est pas ouvert dans un autre programme, puis réessayez.",
      );
    } finally {
      setIsReading(false);
    }
  }, []);

  const run = useCallback(
    async (resume?: ResumePoint) => {
      // biome-ignore lint/suspicious/noUnnecessaryConditions: la ref est modifiée entre deux rendus
      if (isRunningRef.current || !csv || !mapped) return;
      isRunningRef.current = true;
      setPhase("importing");
      setFailure(null);
      try {
        const outcome = await runContactImport({
          fileName,
          rows: mapped.valid,
          resume,
          deps: {
            startImport: async (input) => {
              const result = await deps.startImport(input);
              if (result.success) setSourceName(result.data.sourceName);
              return result;
            },
            importBatch: deps.importBatch,
          },
          onProgress: setProgress,
        });
        setProgress({
          completedBatches: outcome.completedBatches,
          totalBatches: outcome.totalBatches,
          report: outcome.report,
        });
        if (outcome.status === "completed") {
          // Les lignes rejetées avant envoi complètent le rapport : créés + doublons + erreurs = lignes du fichier
          setFinalReport(mergeReports(outcome.report, { created: 0, duplicates: 0, errors: mapped.rejected }));
          resumeRef.current = null;
          setPhase("done");
        } else {
          resumeRef.current = outcome.sourceId
            ? { sourceId: outcome.sourceId, completedBatches: outcome.completedBatches, report: outcome.report }
            : null;
          setFailure(outcome.failure ?? { code: "INTERNAL", message: "Une erreur est survenue." });
          setPhase("failed");
        }
      } finally {
        isRunningRef.current = false;
      }
    },
    [csv, mapped, fileName],
  );

  function reset() {
    setPhase("upload");
    setCsv(null);
    setFileName("");
    setFileError(null);
    setFinalReport(null);
    setFailure(null);
    setSourceName(null);
    setProgress({ completedBatches: 0, totalBatches: 0, report: emptyReport() });
    resumeRef.current = null;
  }

  return (
    <div className="space-y-6 rounded-lg border p-6">
      <ImportStepper current={STEP_BY_PHASE[phase]} />

      {phase === "upload" ? (
        <ImportUploadStep isReading={isReading} errorMessage={fileError} onFile={handleFile} />
      ) : null}

      {phase === "mapping" && csv ? (
        <ImportMappingStep
          fileName={fileName}
          csv={csv}
          mapping={mapping}
          onMappingChange={setMapping}
          onBack={reset}
          onNext={() => {
            if (getMappingProblem(mapping) === null) setPhase("preview");
          }}
        />
      ) : null}

      {phase === "preview" && csv && mapped ? (
        <ImportPreviewStep
          preview={preview}
          totalRows={csv.rows.length}
          validCount={mapped.valid.length}
          rejectedCount={mapped.rejected.length}
          onBack={() => setPhase("mapping")}
          onStart={() => run()}
        />
      ) : null}

      {phase === "importing" ? (
        <ImportProgress
          completedBatches={progress.completedBatches}
          totalBatches={progress.totalBatches}
          created={progress.report.created}
          duplicates={progress.report.duplicates}
        />
      ) : null}

      {phase === "failed" && failure ? (
        <ImportFailureNotice
          failure={failure}
          completedBatches={progress.completedBatches}
          totalBatches={progress.totalBatches}
          created={progress.report.created}
          duplicates={progress.report.duplicates}
          isResuming={false}
          onResume={() => run(resumeRef.current ?? undefined)}
          onReset={reset}
        />
      ) : null}

      {phase === "done" && finalReport && csv ? (
        <ImportReport report={finalReport} totalRows={csv.rows.length} sourceName={sourceName} onReset={reset} />
      ) : null}
    </div>
  );
}
