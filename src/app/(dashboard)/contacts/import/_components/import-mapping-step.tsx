"use client";

import { AlertCircle, ArrowLeft, ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { NativeSelect, NativeSelectOption } from "@/components/ui/native-select";
import {
  type ColumnMapping,
  IMPORT_FIELD_LABELS,
  IMPORT_FIELDS,
  type ImportField,
  type ParsedCsv,
} from "@/lib/contact-import-file";

const NO_COLUMN = "";

type ImportMappingStepProps = {
  fileName: string;
  csv: ParsedCsv;
  mapping: ColumnMapping;
  onMappingChange: (mapping: ColumnMapping) => void;
  onBack: () => void;
  onNext: () => void;
};

/** Problème bloquant éventuel de l'association (e-mail manquant, colonne utilisée deux fois). */
export function getMappingProblem(mapping: ColumnMapping): string | null {
  if (mapping.email === null)
    return "Associez une colonne au champ E-mail pour continuer : c'est le seul champ obligatoire.";
  const used = IMPORT_FIELDS.map((field) => mapping[field]).filter((index) => index !== null);
  if (new Set(used).size !== used.length) return "Une même colonne ne peut être associée qu'à un seul champ.";
  return null;
}

/** Étape 2 : association des colonnes du fichier aux champs du contact. */
export function ImportMappingStep({ fileName, csv, mapping, onMappingChange, onBack, onNext }: ImportMappingStepProps) {
  const problem = getMappingProblem(mapping);
  const lineCount = csv.rows.length;

  function update(field: ImportField, value: string) {
    onMappingChange({ ...mapping, [field]: value === NO_COLUMN ? null : Number(value) });
  }

  return (
    <div className="space-y-6">
      <p className="text-sm">
        <span className="font-medium">{fileName}</span>
        <span className="text-muted-foreground">
          {" "}
          — {lineCount} {lineCount > 1 ? "lignes" : "ligne"} de contacts, séparateur «{" "}
          {csv.delimiter === "\t" ? "tabulation" : csv.delimiter} », encodage{" "}
          {csv.encoding === "utf-8" ? "UTF-8" : "Windows-1252"}
        </span>
      </p>

      <FieldGroup className="max-w-xl">
        {IMPORT_FIELDS.map((field) => {
          const isEmail = field === "email";
          const hasError = isEmail && mapping.email === null;
          const sample = mapping[field] === null ? null : csv.rows[0]?.cells[mapping[field]];
          return (
            <Field key={field} data-invalid={hasError || undefined}>
              <FieldLabel htmlFor={`mapping-${field}`}>
                {IMPORT_FIELD_LABELS[field]}
                {isEmail ? <span className="text-destructive"> *</span> : null}
              </FieldLabel>
              <NativeSelect
                id={`mapping-${field}`}
                className="w-full"
                value={mapping[field] === null ? NO_COLUMN : String(mapping[field])}
                aria-invalid={hasError}
                aria-required={isEmail}
                onChange={(event) => update(field, event.target.value)}
              >
                <NativeSelectOption value={NO_COLUMN}>
                  {isEmail ? "Choisir une colonne…" : "Ne pas importer"}
                </NativeSelectOption>
                {csv.headers.map((header, index) => (
                  // L'index est l'identité d'une colonne : deux en-têtes peuvent porter le même nom
                  // biome-ignore lint/suspicious/noArrayIndexKey: identité positionnelle des colonnes
                  <NativeSelectOption key={index} value={String(index)}>
                    {header || `Colonne ${index + 1}`}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
              {sample ? <FieldDescription>Exemple : {sample}</FieldDescription> : null}
            </Field>
          );
        })}
      </FieldGroup>

      {problem ? (
        <FieldError className="flex items-start gap-2" role="alert">
          <AlertCircle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
          {problem}
        </FieldError>
      ) : null}

      <div className="flex flex-wrap justify-between gap-2">
        <Button type="button" variant="outline" className="cursor-pointer" onClick={onBack}>
          <ArrowLeft />
          Changer de fichier
        </Button>
        <Button type="button" className="cursor-pointer" disabled={problem !== null} onClick={onNext}>
          Voir l'aperçu
          <ArrowRight />
        </Button>
      </div>
    </div>
  );
}
