"use client";

import Link from "next/link";

import { AlertCircle, RotateCcw } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { ImportFailure } from "@/lib/contact-import-runner";

type ImportFailureProps = {
  failure: ImportFailure;
  completedBatches: number;
  totalBatches: number;
  created: number;
  duplicates: number;
  isResuming: boolean;
  onResume: () => void;
  onReset: () => void;
};

/** Import interrompu : dit jusqu'où l'on est allé et ce qui est conservé. Jamais de blocage silencieux. */
export function ImportFailureNotice({
  failure,
  completedBatches,
  totalBatches,
  created,
  duplicates,
  isResuming,
  onResume,
  onReset,
}: ImportFailureProps) {
  // Pas de reprise utile quand le serveur refuse l'import avant tout lot (étape manquante, rôle insuffisant)
  const canResume = failure.code !== "FORBIDDEN" && failure.code !== "NO_STAGE";
  const hasProgress = completedBatches > 0;

  return (
    <div className="space-y-6">
      <Alert variant="destructive">
        <AlertCircle />
        <AlertTitle>{hasProgress ? "Import interrompu" : "Import impossible"}</AlertTitle>
        <AlertDescription>
          <p>{failure.message}</p>
          {hasProgress ? (
            <p>
              {completedBatches} lot{completedBatches > 1 ? "s" : ""} sur {totalBatches} traité
              {completedBatches > 1 ? "s" : ""} : {created} contact{created > 1 ? "s" : ""} créé
              {created > 1 ? "s" : ""}, {duplicates} doublon{duplicates > 1 ? "s" : ""} ignoré
              {duplicates > 1 ? "s" : ""}. Ces contacts sont conservés. Reprendre l'import, ou relancer le même fichier
              plus tard, ne crée que le reste.
            </p>
          ) : null}
        </AlertDescription>
      </Alert>

      <div className="flex flex-wrap gap-2">
        {canResume ? (
          <Button type="button" className="cursor-pointer" disabled={isResuming} onClick={onResume}>
            <RotateCcw />
            Reprendre l'import
          </Button>
        ) : null}
        {failure.code === "NO_STAGE" ? (
          <Button asChild className="cursor-pointer">
            <Link href="/parametres/etapes">Aller aux étapes</Link>
          </Button>
        ) : null}
        <Button type="button" variant="outline" className="cursor-pointer" onClick={onReset}>
          Abandonner
        </Button>
        <Button asChild variant="outline" className="cursor-pointer">
          <Link href="/contacts">Voir les contacts</Link>
        </Button>
      </div>
    </div>
  );
}
