"use client";

import { useEffect, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import { ColorPill } from "@/components/color-pill";
import { ColorSwatchPopover } from "@/components/color-swatch-popover";
import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import {
  deleteTagAction,
  getTagSequenceImpactAction,
  listTagsWithCountAction,
  updateTagAction,
} from "@/server/actions/tags";
import type { TagWithCount } from "@/server/services/contact-types";

import { tagErrorMessage } from "./tag-errors";

function describeCount(count: number): string {
  if (count === 0) return "Aucun contact";
  return `${count} ${count > 1 ? "contacts" : "contact"}`;
}

function describeDeletion(count: number, pausedSequences: number): string {
  const base =
    count === 0
      ? "Aucun contact ne la porte. Les contacts ne sont pas supprimés."
      : `Elle sera retirée de ${count} ${count > 1 ? "contacts" : "contact"}. Les contacts ne sont pas supprimés.`;
  if (pausedSequences === 0) return base;
  return `${base} ${pausedSequences} ${pausedSequences > 1 ? "Séquences déclenchées par cette Étiquette seront mises en pause" : "Séquence déclenchée par cette Étiquette sera mise en pause"} : il faudra leur choisir un autre déclencheur.`;
}

export function TagRow({ tag, canConfigure }: { tag: TagWithCount; canConfigure: boolean }) {
  const router = useRouter();
  const [name, setName] = useState(tag.name);
  const [color, setColor] = useState(tag.color);
  const [nameError, setNameError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [pausedSequences, setPausedSequences] = useState(0);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  // Nombre de contacts relu à l'ouverture de la boîte : celui de la ligne peut dater de plusieurs minutes
  const [deleteCount, setDeleteCount] = useState(tag.contactCount);

  useEffect(() => {
    setName(tag.name);
    setColor(tag.color);
    setDeleteCount(tag.contactCount);
  }, [tag.name, tag.color, tag.contactCount]);

  const isDirty = name.trim() !== tag.name || color !== tag.color;
  const errorId = `tag-name-error-${tag.id}`;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving || !isDirty) return;
    setIsSaving(true);
    setNameError(null);
    const result = await updateTagAction({ id: tag.id, name, color });
    setIsSaving(false);
    if (!result.success) {
      const message = tagErrorMessage(result);
      if (result.code === "NAME_TAKEN" || result.code === "VALIDATION") setNameError(message);
      else toast.error(message);
      if (result.code === "NOT_FOUND") router.refresh();
      return;
    }
    toast.success("Étiquette mise à jour");
    router.refresh();
  }

  async function openDelete() {
    setDeleteError(null);
    setDeleteCount(tag.contactCount);
    setPausedSequences(0);
    setIsDeleteOpen(true);
    try {
      const [fresh, impact] = await Promise.all([
        listTagsWithCountAction(),
        getTagSequenceImpactAction({ id: tag.id }),
      ]);
      if (impact.success) setPausedSequences(impact.data.pausedSequences);
      const current = fresh.success ? fresh.data.find((item) => item.id === tag.id) : undefined;
      if (current) setDeleteCount(current.contactCount);
    } catch {
      // On garde le nombre connu de la ligne
    }
  }

  async function confirmDelete() {
    if (isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    const result = await deleteTagAction({ id: tag.id });
    setIsDeleting(false);
    if (!result.success) {
      setDeleteError(tagErrorMessage(result));
      if (result.code === "NOT_FOUND") router.refresh();
      return;
    }
    setIsDeleteOpen(false);
    const paused = result.data.pausedSequences ?? 0;
    if (paused > 0) {
      toast.warning(
        `${paused} ${paused > 1 ? "Séquences mises en pause" : "Séquence mise en pause"} : choisissez un autre déclencheur.`,
      );
    }
    toast.success(
      result.data.removedLinks > 0
        ? `Étiquette supprimée, retirée de ${result.data.removedLinks} ${result.data.removedLinks > 1 ? "contacts" : "contact"}`
        : "Étiquette supprimée",
    );
    router.refresh();
  }

  return (
    <li className="p-3">
      <form onSubmit={save} className="flex flex-wrap items-center gap-3">
        <ColorSwatchPopover
          label={`Couleur de l'étiquette ${tag.name}`}
          value={color}
          onChange={setColor}
          disabled={!canConfigure || isSaving}
        />

        <div className="grid min-w-40 flex-1 gap-1">
          <Label htmlFor={`tag-name-${tag.id}`} className="sr-only">
            Nom de l'étiquette {tag.name}
          </Label>
          <Input
            id={`tag-name-${tag.id}`}
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              setNameError(null);
            }}
            maxLength={50}
            disabled={!canConfigure || isSaving}
            required
            aria-invalid={nameError ? true : undefined}
            aria-describedby={nameError ? errorId : undefined}
          />
        </div>

        <ColorPill color={color}>{name.trim() || tag.name}</ColorPill>

        <span className="whitespace-nowrap text-muted-foreground text-xs tabular-nums">
          {describeCount(tag.contactCount)}
          {tag.contactCount > 0 ? (
            <>
              {" · "}
              <Link
                href={`/contacts?tag=${tag.id}`}
                className="cursor-pointer rounded-sm text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
              >
                Voir les contacts
              </Link>
            </>
          ) : null}
        </span>

        {canConfigure ? (
          <div className="flex items-center gap-1">
            {isDirty ? (
              <Button type="submit" variant="outline" size="sm" className="cursor-pointer" disabled={isSaving}>
                {isSaving ? <Spinner aria-label="Enregistrement en cours" /> : null}
                Enregistrer
              </Button>
            ) : null}
            <Button
              type="button"
              variant="ghost"
              size="icon-sm"
              className="cursor-pointer text-destructive"
              aria-label={`Supprimer l'étiquette ${tag.name}`}
              onClick={() => void openDelete()}
            >
              <Trash2 />
            </Button>
          </div>
        ) : null}

        {nameError ? (
          <p id={errorId} role="alert" className="w-full text-destructive text-xs">
            {nameError}
          </p>
        ) : null}
      </form>

      <DeleteConfirmationDialog
        open={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
        title={`Supprimer l'étiquette « ${tag.name} » ?`}
        description={describeDeletion(deleteCount, pausedSequences)}
        isPending={isDeleting}
        errorMessage={deleteError}
        onConfirm={() => void confirmDelete()}
      />
    </li>
  );
}
