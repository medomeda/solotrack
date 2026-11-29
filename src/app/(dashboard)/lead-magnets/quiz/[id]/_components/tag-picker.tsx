"use client";

import { useState } from "react";

import { Plus } from "lucide-react";

import { ColorDot } from "@/components/color-dot";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { createTagFromQuizAction } from "@/server/actions/tags";
import { MAX_TAG_NAME_LENGTH, tagNameSchema } from "@/server/schemas/tags";
import type { TagOption } from "@/server/services/contact-types";

const NO_TAG = "__aucune__";
const NEW_TAG = "__nouvelle__";

/**
 * Étiquette posée sur les répondantes d'un profil : choisie parmi celles du workspace, ou créée sur place
 * (éditeur autorisé à créer, jamais à renommer ni supprimer : décision du 28/11/2026).
 */
export function TagPicker({
  id,
  value,
  tags,
  suggestedName,
  isReadOnly,
  onChange,
  onTagCreated,
}: {
  id: string;
  value: string | null;
  tags: readonly TagOption[];
  suggestedName: string;
  isReadOnly: boolean;
  onChange: (tagId: string | null) => void;
  onTagCreated: (tag: TagOption) => void;
}) {
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);
  const isMissing = value !== null && !tags.some((tag) => tag.id === value);

  async function create() {
    const parsed = tagNameSchema.safeParse(name);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Nom invalide");
      return;
    }
    setIsPending(true);
    setError(null);
    const result = await createTagFromQuizAction({ name: parsed.data });
    setIsPending(false);
    if (!result.success) {
      setError(
        result.code === "NAME_TAKEN" ? "Une Étiquette porte déjà ce nom : choisissez-la dans la liste." : result.error,
      );
      return;
    }
    onTagCreated(result.data);
    onChange(result.data.id);
    setIsCreating(false);
    setName("");
  }

  if (isCreating) {
    return (
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <Input
            id={id}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setError(null);
            }}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void create();
              }
              if (event.key === "Escape") setIsCreating(false);
            }}
            maxLength={MAX_TAG_NAME_LENGTH}
            placeholder="Nom de la nouvelle Étiquette"
            autoComplete="off"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? `${id}-error` : undefined}
            className="min-w-0 flex-1 basis-48 md:text-sm"
            autoFocus
          />
          <Button type="button" size="sm" className="cursor-pointer" disabled={isPending} onClick={() => void create()}>
            {isPending ? <Spinner aria-label="Création en cours" /> : <Plus />}
            Créer l'Étiquette
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="cursor-pointer"
            onClick={() => setIsCreating(false)}
          >
            Annuler
          </Button>
        </div>
        {error ? (
          <p id={`${id}-error`} className="text-destructive text-xs">
            {error}
          </p>
        ) : null}
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <Select
        value={value ?? NO_TAG}
        disabled={isReadOnly}
        onValueChange={(next) => {
          if (next === NEW_TAG) {
            setName(suggestedName.slice(0, MAX_TAG_NAME_LENGTH));
            setError(null);
            setIsCreating(true);
            return;
          }
          onChange(next === NO_TAG ? null : next);
        }}
      >
        <SelectTrigger id={id} className="w-full cursor-pointer sm:w-72">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_TAG} className="cursor-pointer">
            Aucune Étiquette
          </SelectItem>
          {isMissing ? (
            <SelectItem value={value} className="cursor-pointer" disabled>
              Étiquette supprimée
            </SelectItem>
          ) : null}
          {tags.map((tag) => (
            <SelectItem key={tag.id} value={tag.id} className="cursor-pointer">
              <ColorDot color={tag.color} />
              {tag.name}
            </SelectItem>
          ))}
          {!isReadOnly ? (
            <>
              <SelectSeparator />
              <SelectItem value={NEW_TAG} className="cursor-pointer">
                <Plus />
                Créer une Étiquette…
              </SelectItem>
            </>
          ) : null}
        </SelectContent>
      </Select>
    </div>
  );
}
