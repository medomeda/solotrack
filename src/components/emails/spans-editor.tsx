"use client";

import { Bold, Italic, Link2, Plus, Trash2, UserRound } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Toggle } from "@/components/ui/toggle";
import { removeAt, replaceAt } from "@/lib/email-blocks";
import { type EmailSpan, safeHttpUrl } from "@/server/schemas/email-content";

type SpansEditorProps = {
  /** Nom accessible de la zone (« Paragraphe 1 », « Puce 2 »…). */
  label: string;
  spans: readonly EmailSpan[];
  onChange: (spans: EmailSpan[]) => void;
  isReadOnly: boolean;
  /** Identifiant du premier champ (cible du lien « Corriger »). */
  firstFieldId?: string;
};

const TOUCH = "max-md:size-11";

/** Erreur d'un lien saisi : vide = pas de lien ; sinon `http(s)` obligatoire. */
export function linkError(href: string | undefined): string | null {
  if (href === undefined || href.trim() === "") return null;
  return safeHttpUrl(href.trim()) === null ? "Lien invalide : commencez par https:// (http ou https seulement)." : null;
}

/**
 * Une suite de fragments de texte : chacun peut être en gras, en italique ou être un lien ; la variable prénom
 * s'insère par un bouton (jamais tapée). Aucune mise en forme libre, aucun HTML : la sortie est le contenu structuré du serveur.
 */
export function SpansEditor({ label, spans, onChange, isReadOnly, firstFieldId }: SpansEditorProps) {
  function patch(index: number, change: Partial<Extract<EmailSpan, { text: string }>>) {
    const current = spans[index];
    if (!current || "variable" in current) return;
    onChange(replaceAt(spans, index, { ...current, ...change }));
  }

  return (
    <fieldset className="m-0 min-w-0 space-y-2 border-0 p-0">
      <legend className="sr-only">{label}</legend>
      {spans.map((span, index) => {
        const key = `${label}-${index}`;
        if ("variable" in span) {
          return (
            <div key={key} className="flex items-center gap-2 rounded-md border bg-muted/40 px-3 py-1.5 text-sm">
              <UserRound className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden />
              <span className="flex-1">
                Prénom du contact{" "}
                <span className="text-muted-foreground text-xs">
                  (remplacé à l'envoi, valeur de remplacement sinon)
                </span>
              </span>
              {isReadOnly ? null : (
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  className={`cursor-pointer ${TOUCH}`}
                  aria-label={`Retirer le prénom (${label})`}
                  onClick={() => onChange(removeAt(spans, index))}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
          );
        }
        const error = linkError(span.href);
        return (
          <div key={key} className="space-y-2 rounded-md border p-2">
            <Textarea
              id={index === 0 ? firstFieldId : undefined}
              value={span.text}
              rows={2}
              maxLength={5000}
              disabled={isReadOnly}
              aria-label={`Texte (${label}, fragment ${index + 1})`}
              placeholder="Votre texte"
              className="min-h-14 resize-y"
              onChange={(event) => patch(index, { text: event.target.value })}
            />
            {isReadOnly ? null : (
              <div className="flex flex-wrap items-center gap-1">
                <Toggle
                  size="sm"
                  variant="outline"
                  pressed={span.bold === true}
                  aria-label={`Gras (${label}, fragment ${index + 1})`}
                  className={`cursor-pointer ${TOUCH}`}
                  onPressedChange={(pressed) => patch(index, { bold: pressed || undefined })}
                >
                  <Bold />
                </Toggle>
                <Toggle
                  size="sm"
                  variant="outline"
                  pressed={span.italic === true}
                  aria-label={`Italique (${label}, fragment ${index + 1})`}
                  className={`cursor-pointer ${TOUCH}`}
                  onPressedChange={(pressed) => patch(index, { italic: pressed || undefined })}
                >
                  <Italic />
                </Toggle>
                <Toggle
                  size="sm"
                  variant="outline"
                  pressed={span.href !== undefined}
                  aria-label={`Lien (${label}, fragment ${index + 1})`}
                  className={`cursor-pointer ${TOUCH}`}
                  onPressedChange={(pressed) => patch(index, { href: pressed ? "" : undefined })}
                >
                  <Link2 />
                </Toggle>
                <span className="flex-1" />
                {spans.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-sm"
                    className={`cursor-pointer ${TOUCH}`}
                    aria-label={`Retirer le fragment ${index + 1} (${label})`}
                    onClick={() => onChange(removeAt(spans, index))}
                  >
                    <Trash2 />
                  </Button>
                ) : null}
              </div>
            )}
            {span.href !== undefined ? (
              <div className="space-y-1">
                <Input
                  type="url"
                  inputMode="url"
                  value={span.href}
                  disabled={isReadOnly}
                  maxLength={2000}
                  placeholder="https://exemple.fr/page"
                  aria-label={`Adresse du lien (${label}, fragment ${index + 1})`}
                  aria-invalid={error !== null}
                  onChange={(event) => patch(index, { href: event.target.value })}
                />
                {error ? (
                  <p role="alert" className="text-destructive text-xs">
                    {error}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        );
      })}
      {isReadOnly ? null : (
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="cursor-pointer max-md:h-11"
            onClick={() => onChange([...spans, { text: "" }])}
          >
            <Plus />
            Ajouter du texte
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="cursor-pointer max-md:h-11"
            onClick={() => onChange([...spans, { variable: "firstName" }])}
          >
            <UserRound />
            Insérer le prénom
          </Button>
        </div>
      )}
    </fieldset>
  );
}
