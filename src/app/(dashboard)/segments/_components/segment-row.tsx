"use client";

import { useEffect, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { Trash2 } from "lucide-react";
import { toast } from "sonner";

import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { segmentErrorMessage } from "@/lib/segment-errors";
import { deleteSegmentAction, renameSegmentAction } from "@/server/actions/segments";
import { DEFAULT_CONTACT_LIST_QUERY, serializeContactListQuery } from "@/server/schemas/contact-filters";
import { MAX_SEGMENT_NAME_LENGTH, type SegmentSummary } from "@/server/schemas/segments";

import { describeSegmentFilters, type SegmentCatalog } from "./segment-summary";

function describeCount(count: number | null): string {
  const value = count ?? 0;
  if (value === 0) return "Aucun contact";
  return `${value.toLocaleString("fr-FR")} ${value > 1 ? "contacts" : "contact"}`;
}

/** Adresse de la Liste avec les filtres effectifs du Segment (critères caducs déjà retirés). */
function contactsHrefFor(segment: SegmentSummary): string {
  const search = serializeContactListQuery({ ...DEFAULT_CONTACT_LIST_QUERY, ...segment.filters }).toString();
  return search ? `/contacts?${search}` : "/contacts";
}

export function SegmentRow({
  segment,
  catalog,
  canConfigure,
}: {
  segment: SegmentSummary;
  catalog: SegmentCatalog;
  canConfigure: boolean;
}) {
  const router = useRouter();
  const [name, setName] = useState(segment.name);
  const [nameError, setNameError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  useEffect(() => setName(segment.name), [segment.name]);

  const chips = describeSegmentFilters(segment.filters, catalog);
  const isDirty = name.trim() !== segment.name;
  const errorId = `segment-name-error-${segment.id}`;

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving || !isDirty) return;
    setIsSaving(true);
    setNameError(null);
    const result = await renameSegmentAction({ id: segment.id, name });
    setIsSaving(false);
    if (!result.success) {
      const message = segmentErrorMessage(result);
      if (result.code === "NAME_TAKEN" || result.code === "VALIDATION") setNameError(message);
      else toast.error(message);
      if (result.code === "NOT_FOUND") router.refresh();
      return;
    }
    toast.success("Segment renommé");
    router.refresh();
  }

  async function confirmDelete() {
    if (isDeleting) return;
    setIsDeleting(true);
    setDeleteError(null);
    const result = await deleteSegmentAction({ id: segment.id });
    setIsDeleting(false);
    if (!result.success) {
      setDeleteError(segmentErrorMessage(result));
      if (result.code === "NOT_FOUND") router.refresh();
      return;
    }
    setIsDeleteOpen(false);
    toast.success("Segment supprimé");
    router.refresh();
  }

  return (
    <li className="space-y-2 p-3">
      <form onSubmit={save} className="flex flex-wrap items-center gap-3">
        {canConfigure ? (
          <div className="grid min-w-48 flex-1 gap-1">
            <Label htmlFor={`segment-name-${segment.id}`} className="sr-only">
              Nom du Segment {segment.name}
            </Label>
            <Input
              id={`segment-name-${segment.id}`}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setNameError(null);
              }}
              maxLength={MAX_SEGMENT_NAME_LENGTH}
              disabled={isSaving}
              required
              aria-invalid={nameError ? true : undefined}
              aria-describedby={nameError ? errorId : undefined}
            />
          </div>
        ) : (
          <h2 className="min-w-48 flex-1 font-semibold text-base">{segment.name}</h2>
        )}

        <span className="whitespace-nowrap text-muted-foreground text-xs tabular-nums">
          {describeCount(segment.contactCount)}
          {" · "}
          <Link
            href={contactsHrefFor(segment)}
            aria-label={`Voir les contacts du Segment ${segment.name}`}
            className="cursor-pointer rounded-sm text-primary underline-offset-2 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring"
          >
            Voir les contacts
          </Link>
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
              aria-label={`Supprimer le Segment ${segment.name}`}
              onClick={() => {
                setDeleteError(null);
                setIsDeleteOpen(true);
              }}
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

      {chips.length > 0 ? (
        <ul aria-label={`Critères du Segment ${segment.name}`} className="flex flex-wrap gap-1.5">
          {chips.map((chip) => (
            <li key={chip} className="rounded-md border bg-secondary px-2 py-0.5 text-secondary-foreground text-xs">
              {chip}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-muted-foreground text-xs">Aucun critère applicable.</p>
      )}

      {segment.ignoredCount > 0 ? (
        <p role="status" className="text-muted-foreground text-xs">
          {segment.ignoredCount} {segment.ignoredCount > 1 ? "critères ignorés" : "critère ignoré"} (élément supprimé ou
          illisible) : le Segment s'applique sans {segment.ignoredCount > 1 ? "eux" : "lui"}.
        </p>
      ) : null}

      <DeleteConfirmationDialog
        open={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
        title={`Supprimer le Segment « ${segment.name} » ?`}
        description="Seul le filtre enregistré est supprimé. Les contacts ne sont pas supprimés."
        isPending={isDeleting}
        errorMessage={deleteError}
        onConfirm={() => void confirmDelete()}
      />
    </li>
  );
}
