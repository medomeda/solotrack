"use client";

import type { ComponentProps, RefCallback } from "react";

import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

/** Hauteur 48 px : cible tactile confortable (≥ 44 px), texte 16 px (pas de zoom automatique sur iOS). */
export const FIELD_CLASS = "h-12 rounded-lg px-3 text-base md:text-base";

export function FieldErrorText({ id, message }: { id: string; message: string | undefined }) {
  if (!message) return null;
  return (
    <p id={id} className="text-destructive text-sm">
      {message}
    </p>
  );
}

/** Libellé avec la mention « facultatif » à droite quand le champ n'est pas obligatoire. */
function FieldLabel({
  htmlFor,
  id,
  label,
  isOptional,
}: {
  htmlFor: string;
  id?: string;
  label: string;
  isOptional: boolean;
}) {
  return (
    <Label id={id} htmlFor={htmlFor} className="flex items-baseline justify-between gap-3 text-sm">
      <span className="min-w-0 break-words">{label}</span>
      {isOptional ? <span className="shrink-0 font-normal text-muted-foreground text-xs">facultatif</span> : null}
    </Label>
  );
}

type TextFieldProps = {
  id: string;
  label: string;
  isOptional: boolean;
  value: string;
  error: string | undefined;
  inputRef?: RefCallback<HTMLInputElement>;
  onChange: (value: string) => void;
} & Pick<
  ComponentProps<"input">,
  "name" | "type" | "inputMode" | "autoComplete" | "autoCapitalize" | "spellCheck" | "maxLength"
>;

export function TextField({ id, label, isOptional, value, error, inputRef, onChange, ...inputProps }: TextFieldProps) {
  const errorId = `${id}-erreur`;
  return (
    <div className="space-y-2">
      <FieldLabel htmlFor={id} label={label} isOptional={isOptional} />
      <Input
        ref={inputRef}
        id={id}
        value={value}
        required={!isOptional}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(event) => onChange(event.target.value)}
        className={FIELD_CLASS}
        {...inputProps}
      />
      <FieldErrorText id={errorId} message={error} />
    </div>
  );
}

type ChoiceFieldProps = {
  id: string;
  label: string;
  isOptional: boolean;
  value: string;
  options: { value: string; label: string }[];
  error: string | undefined;
  triggerRef?: RefCallback<HTMLButtonElement>;
  onChange: (value: string) => void;
};

/** Liste de choix (menu déroulant) : options de 44 px de haut au moins. */
export function ChoiceField({ id, label, isOptional, value, options, error, triggerRef, onChange }: ChoiceFieldProps) {
  const labelId = `${id}-label`;
  const errorId = `${id}-erreur`;
  return (
    <div className="space-y-2">
      <FieldLabel id={labelId} htmlFor={id} label={label} isOptional={isOptional} />
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger
          ref={triggerRef}
          id={id}
          aria-labelledby={labelId}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="h-12! w-full cursor-pointer rounded-lg px-3 text-base"
        >
          <SelectValue placeholder="Choisissez une réponse" />
        </SelectTrigger>
        <SelectContent position="popper">
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value} className="min-h-11 cursor-pointer text-base">
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <FieldErrorText id={errorId} message={error} />
    </div>
  );
}
