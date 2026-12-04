"use client";

import { useEffect, useRef, useState } from "react";

import { CircleAlert } from "lucide-react";

import { PhoneFrame } from "@/app/(dashboard)/lead-magnets/quiz/[id]/_components/phone-frame";
import { HtmlFrame } from "@/components/emails/html-frame";
import { type PreviewDevice, PreviewDeviceToggle } from "@/components/emails/preview-device-toggle";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { describeSequenceError } from "@/lib/email-ui";
import { previewSequenceStepAction } from "@/server/actions/email-sequences";

type Rendered = { subject: string; html: string };

/**
 * Aperçu d'un e-mail de Séquence tel qu'il est enregistré (tous les rôles, aucune écriture), pied de page légal compris.
 * Le rendu est redemandé à chaque ouverture.
 */
export function StepPreviewDialog({
  sequenceId,
  stepId,
  position,
  open,
  onOpenChange,
}: {
  sequenceId: string;
  stepId: string;
  position: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const requestId = useRef(0);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `retryCount` relance la demande
  useEffect(() => {
    if (!open) {
      requestId.current++;
      return;
    }
    const current = ++requestId.current;
    setError(null);
    setRendered(null);
    setDevice(window.matchMedia("(max-width: 639px)").matches ? "mobile" : "desktop");
    void previewSequenceStepAction({ sequenceId, stepId }).then((result) => {
      if (current !== requestId.current) return;
      if (result.success) setRendered({ subject: result.data.subject, html: result.data.html });
      else
        setError(
          result.details?.reason === "content_invalid"
            ? "Le contenu de cet e-mail est illisible : corrigez-le dans l'éditeur."
            : describeSequenceError(result, "Cet e-mail n'existe plus : rechargez la page."),
        );
    });
  }, [open, sequenceId, stepId, retryCount]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>Aperçu de l'e-mail {position}</DialogTitle>
          <DialogDescription>
            Version enregistrée, avec le pied de page légal ajouté automatiquement. Le prénom est celui d'un exemple.
          </DialogDescription>
        </DialogHeader>
        <div className="flex justify-end">
          <PreviewDeviceToggle value={device} onValueChange={setDevice} />
        </div>
        {error ? (
          <div role="alert" className="space-y-2 text-sm">
            <p className="flex items-start gap-2 text-destructive">
              <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
              {error}
            </p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="cursor-pointer max-md:h-11"
              onClick={() => setRetryCount((count) => count + 1)}
            >
              Réessayer
            </Button>
          </div>
        ) : rendered === null ? (
          <Skeleton className="h-[28rem] w-full" aria-label="Chargement de l'aperçu" />
        ) : device === "desktop" ? (
          <div className="overflow-hidden rounded-lg border">
            <p className="truncate border-b bg-muted/50 px-4 py-2 text-sm">
              <span className="text-muted-foreground">Objet : </span>
              <span className="font-medium">{rendered.subject || "Sans objet"}</span>
            </p>
            <HtmlFrame html={rendered.html} title="Aperçu de l'e-mail sur ordinateur" className="h-[32rem]" />
          </div>
        ) : (
          <PhoneFrame>
            <p className="truncate border-b bg-muted/50 px-4 py-2 text-sm">
              <span className="font-medium">{rendered.subject || "Sans objet"}</span>
            </p>
            <HtmlFrame html={rendered.html} title="Aperçu de l'e-mail sur téléphone" className="h-[640px]" />
          </PhoneFrame>
        )}
      </DialogContent>
    </Dialog>
  );
}
