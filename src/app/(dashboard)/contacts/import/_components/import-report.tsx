"use client";

import Link from "next/link";

import { AlertTriangle, CheckCircle2, Download, RotateCcw } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { buildErrorsCsv, reportTotal } from "@/lib/contact-import-file";
import { downloadTextFile, formatFileDate } from "@/lib/download-file.client";
import type { ImportBatchReport } from "@/server/schemas/contact-import";

const VISIBLE_ERRORS = 200;

type ImportReportProps = {
  report: ImportBatchReport;
  totalRows: number;
  sourceName: string | null;
  onReset: () => void;
};

/** Rapport de fin d'import : créés / doublons ignorés / erreurs, avec détail des erreurs téléchargeable. */
export function ImportReport({ report, totalRows, sourceName, onReset }: ImportReportProps) {
  const total = reportTotal(report);
  const isConsistent = total === totalRows;
  const errorCount = report.errors.length;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-2">
        <CheckCircle2 className="text-primary size-5" aria-hidden="true" />
        <h2 className="text-lg font-semibold" tabIndex={-1} id="import-report-title">
          Import terminé
        </h2>
      </div>

      <dl className="grid divide-y rounded-lg border sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="space-y-1 p-4">
          <dt className="text-muted-foreground text-sm">Contacts créés</dt>
          <dd className="text-2xl font-semibold tabular-nums">{report.created}</dd>
        </div>
        <div className="space-y-1 p-4">
          <dt className="text-muted-foreground text-sm">Doublons ignorés</dt>
          <dd className="text-2xl font-semibold tabular-nums">{report.duplicates}</dd>
        </div>
        <div className="space-y-1 p-4">
          <dt className="text-muted-foreground text-sm">Lignes en erreur</dt>
          <dd className="text-2xl font-semibold tabular-nums">{errorCount}</dd>
        </div>
      </dl>

      <p className="text-muted-foreground text-sm">
        {report.created} + {report.duplicates} + {errorCount} = {total} sur {totalRows}{" "}
        {totalRows > 1 ? "lignes" : "ligne"} de contacts dans le fichier.
        {sourceName ? ` Origine des contacts créés : ${sourceName}.` : null}
      </p>

      {isConsistent ? null : (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Le total ne correspond pas au fichier</AlertTitle>
          <AlertDescription>
            Le rapport couvre {total} lignes alors que le fichier en contient {totalRows}. Vérifiez la liste des
            contacts avant de relancer l'import : les doublons seront ignorés.
          </AlertDescription>
        </Alert>
      )}

      {errorCount > 0 ? (
        <section className="space-y-3" aria-labelledby="import-errors-title">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 id="import-errors-title" className="font-medium">
              Détail des erreurs
            </h3>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer"
              onClick={() => downloadTextFile(`erreurs-import-${formatFileDate()}.csv`, buildErrorsCsv(report.errors))}
            >
              <Download />
              Télécharger le détail (CSV)
            </Button>
          </div>
          <ScrollArea className="max-h-72 rounded-lg border">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="text-foreground h-10 w-24 px-4 font-medium">Ligne</TableHead>
                  <TableHead className="text-foreground h-10 px-4 font-medium">Motif</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {report.errors.slice(0, VISIBLE_ERRORS).map((error) => (
                  <TableRow key={`${error.line}-${error.reason}`}>
                    <TableCell className="px-4 tabular-nums">{error.line}</TableCell>
                    <TableCell className="px-4">{error.reason}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </ScrollArea>
          {errorCount > VISIBLE_ERRORS ? (
            <p className="text-muted-foreground text-sm">
              Les {VISIBLE_ERRORS} premières erreurs sont affichées ; le fichier téléchargé contient les {errorCount}.
            </p>
          ) : null}
        </section>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button asChild className="cursor-pointer">
          <Link href="/contacts">Voir les contacts</Link>
        </Button>
        <Button type="button" variant="outline" className="cursor-pointer" onClick={onReset}>
          <RotateCcw />
          Importer un autre fichier
        </Button>
      </div>
    </div>
  );
}
