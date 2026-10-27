"use client";

import { type DragEvent, useRef, useState } from "react";

import { AlertCircle, FileSpreadsheet } from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

type ImportUploadStepProps = {
  isReading: boolean;
  errorMessage: string | null;
  onFile: (file: File) => void;
};

/** Étape 1 : dépôt (glisser-déposer) ou choix d'un fichier CSV. */
export function ImportUploadStep({ isReading, errorMessage, onFile }: ImportUploadStepProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files[0];
    if (file && !isReading) onFile(file);
  }

  return (
    <div className="space-y-4">
      {errorMessage ? (
        <Alert variant="destructive">
          <AlertCircle />
          <AlertTitle>Fichier non utilisable</AlertTitle>
          <AlertDescription>{errorMessage}</AlertDescription>
        </Alert>
      ) : null}

      {/* Le glisser-déposer est un confort : le bouton ci-dessous reste le chemin accessible au clavier */}
      {/* biome-ignore lint/a11y/noStaticElementInteractions: zone de dépôt, équivalent clavier fourni */}
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "flex flex-col items-center gap-3 rounded-lg border border-dashed px-6 py-12 text-center transition-colors",
          isDragging && "border-primary bg-muted/50",
        )}
      >
        <FileSpreadsheet className="text-muted-foreground size-8" aria-hidden="true" />
        <div className="space-y-1">
          <p className="font-medium">Déposez votre fichier CSV ici</p>
          <p className="text-muted-foreground text-sm">
            ou choisissez-le sur votre ordinateur. Colonnes reconnues : e-mail (obligatoire), prénom, nom, téléphone.
          </p>
        </div>
        <input
          ref={inputRef}
          id="import-file"
          type="file"
          accept=".csv,.txt,text/csv,text/plain"
          className="sr-only"
          tabIndex={-1}
          aria-label="Fichier CSV à importer"
          onChange={(event) => {
            const file = event.target.files?.[0];
            // Réinitialise le champ pour pouvoir re-choisir le même fichier après correction
            event.target.value = "";
            if (file) onFile(file);
          }}
        />
        <Button type="button" className="cursor-pointer" disabled={isReading} onClick={() => inputRef.current?.click()}>
          {isReading ? <Spinner /> : null}
          {isReading ? "Lecture du fichier…" : "Choisir un fichier"}
        </Button>
        <p className="text-muted-foreground text-xs">
          Fichier CSV de 10 Mo maximum, séparateur virgule ou point-virgule.
        </p>
      </div>
      <p role="status" className="sr-only">
        {isReading ? "Lecture du fichier en cours" : ""}
      </p>
    </div>
  );
}
