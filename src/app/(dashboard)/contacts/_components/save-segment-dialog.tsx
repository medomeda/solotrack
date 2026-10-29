"use client";

import { useId, useState } from "react";

import { useRouter } from "next/navigation";

import { BookmarkPlus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { segmentErrorMessage } from "@/lib/segment-errors";
import { createSegmentAction } from "@/server/actions/segments";
import type { ContactFilters } from "@/server/schemas/contact-filters";
import { MAX_SEGMENT_NAME_LENGTH } from "@/server/schemas/segments";

/** « Enregistrer comme Segment » : nomme le filtre actif et l'enregistre (administrateur uniquement). */
export function SaveSegmentDialog({ filters }: { filters: ContactFilters }) {
  const router = useRouter();
  const fieldId = useId();
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  function handleOpenChange(open: boolean) {
    if (isSaving) return;
    setIsOpen(open);
    if (open) {
      setName("");
      setError(null);
    }
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;
    if (name.trim() === "") {
      setError("Le nom du Segment est obligatoire");
      return;
    }
    setIsSaving(true);
    setError(null);
    const result = await createSegmentAction({ name, filters });
    setIsSaving(false);
    if (!result.success) {
      const message = segmentErrorMessage(result);
      if (result.code === "NAME_TAKEN" || result.code === "VALIDATION") setError(message);
      else {
        toast.error(message);
        setIsOpen(false);
      }
      return;
    }
    setIsOpen(false);
    toast.success(`Segment « ${result.data.name} » enregistré`);
    router.refresh();
  }

  return (
    <Dialog open={isOpen} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" className="cursor-pointer max-md:h-9">
          <BookmarkPlus />
          Enregistrer comme Segment
        </Button>
      </DialogTrigger>
      <DialogContent>
        <form onSubmit={save} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Enregistrer comme Segment</DialogTitle>
            <DialogDescription>
              Le Segment garde les filtres actuels (pas le tri). Il se met à jour tout seul quand vos contacts changent.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor={fieldId}>Nom du Segment</Label>
            <Input
              id={fieldId}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
              maxLength={MAX_SEGMENT_NAME_LENGTH}
              autoComplete="off"
              placeholder="Ex. Prospects chauds"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? `${fieldId}-error` : undefined}
            />
            {error ? (
              <p id={`${fieldId}-error`} role="alert" className="text-destructive text-xs">
                {error}
              </p>
            ) : null}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" className="cursor-pointer" onClick={() => handleOpenChange(false)}>
              Annuler
            </Button>
            <Button type="submit" className="cursor-pointer" disabled={isSaving}>
              {isSaving ? <Spinner aria-label="Enregistrement en cours" /> : null}
              Enregistrer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
