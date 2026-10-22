"use client";

import { type ReactNode, useEffect, useRef, useState } from "react";

import Link from "next/link";

import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { type ContactPatchInput, contactPatchSchema } from "@/server/schemas/contacts";

import { FieldRow } from "./field-row";

export type SaveOutcome = { ok: true } | { ok: false; message: string; existingContactId?: string };

type InlineFieldName = "email" | "firstName" | "lastName" | "phone" | "leadScore";

type InlineFieldProps = {
  id: string;
  label: string;
  field: InlineFieldName;
  /** Valeur actuelle sous forme de texte ("" si non renseignée). */
  value: string;
  inputType?: "text" | "email" | "tel" | "number";
  isReadOnly: boolean;
  onSave: (patch: ContactPatchInput) => Promise<SaveOutcome>;
};

type FieldError = { message: string; existingContactId?: string };

/**
 * Champ éditable en ligne : un clic ouvre la saisie, Entrée ou la perte de focus enregistre, Échap annule.
 * En cas d'échec, la valeur précédente est restaurée et le message reste affiché.
 */
export function InlineField({ id, label, field, value, inputType = "text", isReadOnly, onSave }: InlineFieldProps) {
  const [isEditing, setIsEditing] = useState(false);
  const [draft, setDraft] = useState(value);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<FieldError | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  // Empêche un second enregistrement (Entrée suivi de la perte de focus, ou Échap suivi du blur)
  const isHandledRef = useRef<boolean>(false);
  const errorId = `${id}-error`;
  const isNumber = inputType === "number";

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    } else {
      isHandledRef.current = false;
    }
  }, [isEditing]);

  function startEditing() {
    setDraft(value);
    setError(null);
    setIsEditing(true);
  }

  function cancel() {
    isHandledRef.current = true;
    setError(null);
    setIsEditing(false);
  }

  async function commit() {
    if (isHandledRef.current) return;
    const trimmed = draft.trim();
    if (trimmed === value) {
      isHandledRef.current = true;
      setIsEditing(false);
      return;
    }
    if (isNumber && trimmed === "") {
      setError({ message: "Le score doit être un nombre" });
      return;
    }

    const patch: ContactPatchInput = { [field]: isNumber ? Number(trimmed) : trimmed };
    const parsed = contactPatchSchema.safeParse(patch);
    if (!parsed.success) {
      setError({ message: parsed.error.issues[0]?.message ?? "Valeur invalide" });
      return;
    }

    isHandledRef.current = true;
    setError(null);
    setIsSaving(true);
    const outcome = await onSave(patch);
    setIsSaving(false);
    setIsEditing(false);
    if (!outcome.ok) setError({ message: outcome.message, existingContactId: outcome.existingContactId });
  }

  const displayValue = value === "" ? null : value;

  let control: ReactNode;
  if (isReadOnly) {
    control = (
      <span id={id} className={cn("flex h-8 items-center text-sm", !displayValue && "text-muted-foreground")}>
        {displayValue ?? "Non renseigné"}
      </span>
    );
  } else if (isEditing) {
    control = (
      <div className="flex items-center gap-2">
        <Input
          id={id}
          ref={inputRef}
          type={inputType}
          min={isNumber ? 0 : undefined}
          step={isNumber ? 1 : undefined}
          value={draft}
          readOnly={isSaving}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          onChange={(event) => setDraft(event.target.value)}
          onBlur={() => void commit()}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              void commit();
            } else if (event.key === "Escape") {
              event.preventDefault();
              cancel();
            }
          }}
        />
        {isSaving ? <Spinner aria-label="Enregistrement en cours" /> : null}
      </div>
    );
  } else {
    control = (
      <button
        id={id}
        type="button"
        aria-label={`Modifier ${label}`}
        aria-describedby={error ? errorId : undefined}
        onClick={startEditing}
        className={cn(
          "-mx-1.5 flex h-8 w-full cursor-pointer items-center rounded-md px-1.5 text-left text-sm outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50",
          !displayValue && "text-muted-foreground",
        )}
      >
        <span className="overflow-hidden text-ellipsis">{displayValue ?? "Non renseigné"}</span>
      </button>
    );
  }

  return (
    <FieldRow label={label} htmlFor={id}>
      {control}
      {error ? (
        <p id={errorId} role="alert" className="mt-1 text-destructive text-sm">
          {error.message}
          {error.existingContactId ? (
            <>
              {" "}
              <Link href={`/contacts/${error.existingContactId}`} className="cursor-pointer font-medium underline">
                Voir la fiche
              </Link>
            </>
          ) : null}
        </p>
      ) : null}
    </FieldRow>
  );
}
