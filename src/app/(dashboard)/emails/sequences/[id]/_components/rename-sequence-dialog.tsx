"use client";

import { useId, useState } from "react";

import { useRouter } from "next/navigation";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { EMAIL_SEQUENCE_NAME_MAX_LENGTH } from "@/db/constants";
import { describeSequenceError } from "@/lib/email-ui";
import { renameSequenceAction } from "@/server/actions/email-sequences";
import { sequenceNameSchema } from "@/server/schemas/email-sequences";

/** Renommer une Séquence (éditeur, admin) : permis dans tous les statuts, même active ; les contacts ne le voient pas. */
export function RenameSequenceDialog({
  sequenceId,
  currentName,
  open,
  onOpenChange,
}: {
  sequenceId: string;
  currentName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const fieldId = useId();
  const [name, setName] = useState(currentName);
  const [error, setError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(currentName);
      setError(null);
    }
  }

  function handleOpenChange(next: boolean) {
    if (isSaving) return;
    onOpenChange(next);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;
    const check = sequenceNameSchema.safeParse(name);
    if (!check.success) {
      setError(check.error.issues[0]?.message ?? "Nom invalide");
      return;
    }
    if (check.data === currentName) {
      onOpenChange(false);
      return;
    }
    setIsSaving(true);
    setError(null);
    const result = await renameSequenceAction({ sequenceId, name: check.data });
    setIsSaving(false);
    if (!result.success) {
      setError(describeSequenceError(result));
      return;
    }
    onOpenChange(false);
    toast.success("Séquence renommée");
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <form onSubmit={save} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Renommer la Séquence</DialogTitle>
            <DialogDescription>
              Le nom n'est visible que de votre équipe ; les contacts ne le voient pas.
            </DialogDescription>
          </DialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor={fieldId}>Nom de la Séquence</Label>
            <Input
              id={fieldId}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
              maxLength={EMAIL_SEQUENCE_NAME_MAX_LENGTH}
              autoComplete="off"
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
              Renommer
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
