"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Plus } from "lucide-react";
import { toast } from "sonner";

import { ColorSwatchPicker } from "@/components/color-swatch-picker";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { TAG_PALETTE } from "@/lib/tag-palette";
import { createTagAction } from "@/server/actions/tags";
import type { TagWithCount } from "@/server/services/contact-types";

import { tagErrorMessage } from "./tag-errors";
import { TagRow } from "./tag-row";

/** Teinte proposée par défaut : la suivante de la palette, pour varier d'une étiquette à l'autre. */
function nextPaletteHex(existingCount: number): string {
  return TAG_PALETTE[existingCount % TAG_PALETTE.length].hex;
}

/** Création, renommage, couleur et suppression des étiquettes (admin uniquement en écriture). */
export function TagsManager({ tags, canConfigure }: { tags: TagWithCount[]; canConfigure: boolean }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [color, setColor] = useState(nextPaletteHex(tags.length));
  const [error, setError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);

  async function create(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isCreating) return;
    setIsCreating(true);
    setError(null);
    const result = await createTagAction({ name, color });
    setIsCreating(false);
    if (!result.success) {
      const message = tagErrorMessage(result);
      if (result.code === "NAME_TAKEN" || result.code === "VALIDATION") setError(message);
      else toast.error(message);
      return;
    }
    toast.success("Étiquette créée");
    setName("");
    setColor(nextPaletteHex(tags.length + 1));
    router.refresh();
  }

  return (
    <div className="space-y-6">
      {canConfigure ? (
        <form onSubmit={create} className="flex flex-wrap items-end gap-3 rounded-lg border p-3">
          <div className="grid flex-1 gap-1.5">
            <Label htmlFor="new-tag-name">Nom de l'étiquette</Label>
            <Input
              id="new-tag-name"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
              maxLength={50}
              required
              autoComplete="off"
              placeholder="Ex. À relancer"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? "new-tag-error" : undefined}
            />
          </div>
          <div className="grid gap-1.5">
            <span className="font-medium text-sm leading-none">Couleur</span>
            <ColorSwatchPicker label="Couleur de la nouvelle étiquette" value={color} onChange={setColor} />
          </div>
          <Button type="submit" className="cursor-pointer" disabled={isCreating}>
            {isCreating ? <Spinner aria-label="Création en cours" /> : <Plus />}
            Ajouter l'étiquette
          </Button>
          {error ? (
            <p id="new-tag-error" role="alert" className="w-full text-destructive text-xs">
              {error}
            </p>
          ) : null}
        </form>
      ) : (
        <p className="text-muted-foreground text-sm">
          Lecture seule : seul un administrateur peut modifier les étiquettes.
        </p>
      )}

      {tags.length === 0 ? (
        <p className="text-muted-foreground text-sm">
          Aucune étiquette.{" "}
          {canConfigure ? "Créez la première étiquette ci-dessus." : "Un administrateur doit en créer une."}
        </p>
      ) : (
        <ul className="divide-y rounded-lg border">
          {tags.map((tag) => (
            <TagRow key={tag.id} tag={tag} canConfigure={canConfigure} />
          ))}
        </ul>
      )}
    </div>
  );
}
