"use client";

import { useId, useState } from "react";

import { useRouter } from "next/navigation";

import { CircleAlert } from "lucide-react";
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
import { EMAIL_TEMPLATE_NAME_MAX_LENGTH } from "@/db/constants";
import { describeTemplateError } from "@/lib/email-ui";
import { saveCampaignAsTemplateAction } from "@/server/actions/email-templates";
import { templateNameSchema } from "@/server/schemas/email-templates";

/** Résultat de l'enregistrement des modifications en attente (éditeur) : `null` s'il n'y avait rien à enregistrer. */
type PendingSaveOutcome = { ok: true } | { ok: false; message: string } | null;

/**
 * « Enregistrer comme Modèle » (éditeur, admin ; tout statut de Campagne) : copie l'objet, le texte d'aperçu et les blocs
 * de la version enregistrée de la Campagne. Depuis l'éditeur, `savePending` enregistre d'abord les modifications en
 * cours ; s'il échoue, l'utilisateur est prévenu que le Modèle reprendra la dernière version enregistrée.
 */
export function SaveAsTemplateDialog({
  campaignId,
  defaultName,
  open,
  onOpenChange,
  savePending,
}: {
  campaignId: string;
  defaultName: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  savePending?: () => Promise<PendingSaveOutcome>;
}) {
  const router = useRouter();
  const fieldId = useId();
  const [name, setName] = useState(defaultName);
  const [error, setError] = useState<string | null>(null);
  const [unsavedWarning, setUnsavedWarning] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // Chaque ouverture repart du nom actuel de la Campagne
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) {
      setName(defaultName.trim().slice(0, EMAIL_TEMPLATE_NAME_MAX_LENGTH));
      setError(null);
      setUnsavedWarning(null);
    }
  }

  function handleOpenChange(next: boolean) {
    if (isSaving) return;
    onOpenChange(next);
  }

  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;
    const check = templateNameSchema.safeParse(name);
    if (!check.success) {
      setError(check.error.issues[0]?.message ?? "Nom invalide");
      return;
    }
    setIsSaving(true);
    setError(null);

    // Le serveur copie la version EN BASE : on enregistre d'abord le brouillon (une seule fois, l'avertissement affiché
    // vaut accord pour continuer avec la dernière version enregistrée)
    if (savePending && unsavedWarning === null) {
      const outcome = await savePending();
      if (outcome && !outcome.ok) {
        setIsSaving(false);
        setUnsavedWarning(outcome.message);
        return;
      }
    }

    const result = await saveCampaignAsTemplateAction({ campaignId, name: check.data });
    setIsSaving(false);
    if (!result.success) {
      setError(describeTemplateError(result, "Cette Campagne n'existe plus : rechargez la page."));
      return;
    }
    onOpenChange(false);
    toast.success(`Modèle « ${check.data} » enregistré`, {
      action: { label: "Voir les Modèles", onClick: () => router.push("/emails/modeles") },
    });
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent>
        <form onSubmit={save} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Enregistrer comme Modèle</DialogTitle>
            <DialogDescription>
              Le Modèle reprend l'objet, le texte d'aperçu et le contenu de cette Campagne, sans ses destinataires. Vous
              pourrez l'utiliser pour démarrer vos prochaines campagnes.
            </DialogDescription>
          </DialogHeader>
          {unsavedWarning ? (
            <p
              role="alert"
              className="flex items-start gap-2 rounded-md bg-warning-subtle px-3 py-2.5 text-sm text-warning"
            >
              <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
              <span>
                Vos dernières modifications n'ont pas pu être enregistrées ({unsavedWarning}). Le Modèle reprendra la
                dernière version enregistrée de la Campagne.
              </span>
            </p>
          ) : null}
          <div className="grid gap-1.5">
            <Label htmlFor={fieldId}>Nom du Modèle</Label>
            <Input
              id={fieldId}
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                setError(null);
              }}
              maxLength={EMAIL_TEMPLATE_NAME_MAX_LENGTH}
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
              {unsavedWarning ? "Enregistrer quand même" : "Enregistrer le Modèle"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
