"use client";

import { Plus, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { QUIZ_MAX_RESULT_ITEMS, QUIZ_RESULT_ITEM_MAX_LENGTH } from "@/server/schemas/quiz-content";

import { ICON_BUTTON_CLASS, SMALL_BUTTON_CLASS } from "./builder-ui";

type ResultListEditorProps = {
  id: string;
  label: string;
  /** Article + nom au singulier pour les libellés d'action (« une force »). */
  itemLabel: string;
  placeholder: string;
  items: readonly string[];
  isReadOnly: boolean;
  onChange: (items: string[]) => void;
};

/** Liste facultative du résultat (forces, axes de progrès, recommandations) : 5 éléments de 200 caractères au plus. */
export function ResultListEditor({
  id,
  label,
  itemLabel,
  placeholder,
  items,
  isReadOnly,
  onChange,
}: ResultListEditorProps) {
  const hasEmpty = items.some((item) => item.trim() === "");

  function add() {
    onChange([...items, ""]);
    // Le nouveau champ apparaît au rendu suivant : on y place le curseur
    requestAnimationFrame(() => document.getElementById(`${id}-${items.length}`)?.focus());
  }

  return (
    <fieldset className="space-y-2">
      <legend className="mb-1 flex w-full items-baseline justify-between gap-2 font-medium text-sm">
        {label}
        <span className="font-normal text-muted-foreground text-xs tabular-nums">
          {items.length} / {QUIZ_MAX_RESULT_ITEMS}
        </span>
      </legend>
      {items.length === 0 ? (
        <p className="text-muted-foreground text-xs">Facultatif : rien ne s'affiche si vide.</p>
      ) : null}
      <ul className="space-y-2">
        {items.map((item, index) => (
          // Pas d'identifiant par élément : l'ordre ne change qu'à l'ajout et à la suppression
          // biome-ignore lint/suspicious/noArrayIndexKey: éléments de liste sans identifiant
          <li key={index} className="flex items-center gap-2">
            <Input
              id={`${id}-${index}`}
              aria-label={`${label} : élément ${index + 1}`}
              value={item}
              onChange={(event) =>
                onChange(items.map((candidate, position) => (position === index ? event.target.value : candidate)))
              }
              maxLength={QUIZ_RESULT_ITEM_MAX_LENGTH}
              disabled={isReadOnly}
              placeholder={placeholder}
              aria-invalid={item.trim() === "" ? true : undefined}
              className="h-11 min-w-0 flex-1 sm:h-8 md:text-sm"
            />
            {!isReadOnly ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className={`${ICON_BUTTON_CLASS} text-muted-foreground hover:text-destructive`}
                aria-label={`Retirer l'élément ${index + 1} de ${label.toLowerCase()}`}
                onClick={() => onChange(items.filter((_, position) => position !== index))}
              >
                <X />
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
      {hasEmpty ? <p className="text-destructive text-xs">Complétez ou retirez les éléments vides.</p> : null}
      {!isReadOnly && items.length < QUIZ_MAX_RESULT_ITEMS ? (
        <Button type="button" variant="ghost" size="sm" className={SMALL_BUTTON_CLASS} onClick={add}>
          <Plus />
          Ajouter {itemLabel}
        </Button>
      ) : null}
    </fieldset>
  );
}
