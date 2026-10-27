"use client";

import { AlertTriangle, ArrowLeft, Upload } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import type { PreviewRow } from "@/lib/contact-import-file";
import { IMPORT_BATCH_MAX_ROWS } from "@/server/schemas/contact-import";

const EMPTY_VALUE = "—";

type ImportPreviewStepProps = {
  preview: PreviewRow[];
  totalRows: number;
  validCount: number;
  rejectedCount: number;
  onBack: () => void;
  onStart: () => void;
};

/** Étape 3 : aperçu des premières lignes telles qu'elles seront importées, puis lancement. */
export function ImportPreviewStep({
  preview,
  totalRows,
  validCount,
  rejectedCount,
  onBack,
  onStart,
}: ImportPreviewStepProps) {
  const batchCount = Math.ceil(validCount / IMPORT_BATCH_MAX_ROWS);

  return (
    <div className="space-y-6">
      <p className="text-muted-foreground text-sm">
        Voici les {preview.length} premières lignes telles qu'elles seront importées. Les contacts rejoindront la
        première étape du parcours commercial, avec l'origine « Import manuel ».
      </p>

      <div className="overflow-x-auto rounded-lg border">
        <Table>
          <TableHeader>
            <TableRow className="hover:bg-transparent">
              <TableHead className="text-foreground h-10 px-4 font-medium">Ligne</TableHead>
              <TableHead className="text-foreground h-10 px-4 font-medium">Prénom</TableHead>
              <TableHead className="text-foreground h-10 px-4 font-medium">Nom</TableHead>
              <TableHead className="text-foreground h-10 px-4 font-medium">E-mail</TableHead>
              <TableHead className="text-foreground h-10 px-4 font-medium">Téléphone</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {preview.map((row) => (
              <TableRow key={row.line}>
                <TableCell className="text-muted-foreground px-4">{row.line}</TableCell>
                <TableCell className="px-4">{row.firstName || EMPTY_VALUE}</TableCell>
                <TableCell className="px-4">{row.lastName || EMPTY_VALUE}</TableCell>
                <TableCell className="px-4">
                  <span className="flex flex-wrap items-center gap-2">
                    {row.email || EMPTY_VALUE}
                    {row.isEmailValid ? null : (
                      <Badge variant="destructive" className="rounded-sm">
                        {row.email ? "E-mail invalide" : "E-mail manquant"}
                      </Badge>
                    )}
                  </span>
                </TableCell>
                <TableCell className="px-4">{row.phone || EMPTY_VALUE}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>

      <dl className="flex flex-wrap gap-x-8 gap-y-2 text-sm">
        <div>
          <dt className="text-muted-foreground">Lignes dans le fichier</dt>
          <dd className="font-medium">{totalRows}</dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Prêtes à être envoyées</dt>
          <dd className="font-medium">
            {validCount}
            {batchCount > 1 ? ` (en ${batchCount} lots)` : null}
          </dd>
        </div>
        <div>
          <dt className="text-muted-foreground">Rejetées (e-mail absent ou invalide)</dt>
          <dd className="font-medium">{rejectedCount}</dd>
        </div>
      </dl>

      {validCount === 0 ? (
        <Alert variant="destructive">
          <AlertTriangle />
          <AlertTitle>Aucune ligne importable</AlertTitle>
          <AlertDescription>
            Aucune ligne ne contient d'e-mail valide. Revenez à l'étape précédente pour vérifier la colonne associée.
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex flex-wrap justify-between gap-2">
        <Button type="button" variant="outline" className="cursor-pointer" onClick={onBack}>
          <ArrowLeft />
          Modifier les colonnes
        </Button>
        <Button type="button" className="cursor-pointer" disabled={validCount === 0} onClick={onStart}>
          <Upload />
          Importer {validCount} {validCount > 1 ? "contacts" : "contact"}
        </Button>
      </div>
    </div>
  );
}
