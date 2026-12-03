"use client";

import { type RefObject, useEffect, useRef, useState } from "react";

import { CircleAlert, SquarePen } from "lucide-react";

import { PhoneFrame } from "@/app/(dashboard)/lead-magnets/quiz/[id]/_components/phone-frame";
import { HtmlFrame } from "@/components/emails/html-frame";
import { type PreviewDevice, PreviewDeviceToggle } from "@/components/emails/preview-device-toggle";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { describeEmailError } from "@/lib/email-ui";
import type { Result } from "@/lib/result";
import { previewTemplateAction } from "@/server/actions/email-templates";

import { type TemplateSource, useCreateFromTemplate } from "./use-create-from-template";

type Rendered = { subject: string; html: string };

/** Message français d'un échec d'aperçu : les cas propres au Modèle d'abord, sinon le message commun des e-mails. */
function describePreviewError(result: Extract<Result<unknown>, { success: false }>, source: TemplateSource): string {
  if (result.code === "NOT_FOUND" || (source.kind === "starter" && result.code === "VALIDATION" && !result.details)) {
    return "Ce Modèle n'est plus disponible : rechargez la page.";
  }
  if (result.details?.reason === "content_invalid") {
    return "Le contenu de ce Modèle est illisible : l'aperçu est impossible.";
  }
  if (result.code === "INTERNAL") return "L'aperçu n'a pas pu être préparé : réessayez dans un instant.";
  return describeEmailError(result);
}

/**
 * Aperçu d'un Modèle (de départ ou du workspace) SANS créer de brouillon : le rendu est demandé à l'ouverture, en lecture
 * seule. « Utiliser ce Modèle » (éditeur, admin) reprend l'action des cartes : c'est elle seule qui crée une Campagne.
 */
export function TemplatePreviewDialog({
  source,
  canWrite,
  open,
  onOpenChange,
  returnFocusRef,
}: {
  source: TemplateSource;
  canWrite: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Élément qui reprend le focus à la fermeture (le dialogue est ouvert sans déclencheur Radix). */
  returnFocusRef?: RefObject<HTMLElement | null>;
}) {
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);
  const requestId = useRef(0);
  const { isUsing, use } = useCreateFromTemplate(source);

  const input = source.kind === "starter" ? { starterKey: source.key } : { templateId: source.id };
  const inputKey = JSON.stringify(input);

  // Rendu demandé à chaque ouverture (le Modèle a pu changer) ; une réponse arrivée après fermeture est ignorée
  // biome-ignore lint/correctness/useExhaustiveDependencies: `inputKey` résume l'entrée
  useEffect(() => {
    if (!open) {
      requestId.current++;
      return;
    }
    const current = ++requestId.current;
    setError(null);
    // Sur un petit écran, la vue téléphone est la plus parlante
    setDevice(window.matchMedia("(max-width: 639px)").matches ? "mobile" : "desktop");
    void previewTemplateAction(input).then((result) => {
      if (current !== requestId.current) return;
      if (result.success) {
        setRendered({ subject: result.data.subject, html: result.data.html });
        setError(null);
      } else {
        setRendered(null);
        setError(describePreviewError(result, source));
      }
    });
  }, [open, inputKey, retryCount]);

  const isLoading = open && rendered === null && error === null;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="flex h-[min(90dvh,50rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
        onCloseAutoFocus={(event) => {
          if (!returnFocusRef?.current) return;
          event.preventDefault();
          returnFocusRef.current.focus();
        }}
      >
        <DialogHeader className="gap-1.5 border-b p-4">
          <DialogTitle className="break-words leading-snug">{source.name}</DialogTitle>
          <DialogDescription>
            Aperçu avec un prénom d'exemple. Rien n'est créé tant que vous n'utilisez pas ce Modèle.
          </DialogDescription>
        </DialogHeader>

        {/* Colonne flexible : en vue « Ordinateur », le cadre de l'e-mail occupe toute la hauteur restante du dialogue */}
        <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="min-w-0 flex-1 break-words text-sm" data-testid="template-preview-subject">
              <span className="text-muted-foreground">Objet : </span>
              <span className="font-medium">{rendered ? rendered.subject || "Sans objet" : "…"}</span>
            </p>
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
                onClick={() => {
                  setError(null);
                  setRetryCount((count) => count + 1);
                }}
              >
                Réessayer
              </Button>
            </div>
          ) : null}

          {isLoading ? <Skeleton className="min-h-[24rem] w-full flex-1" aria-label="Chargement de l'aperçu" /> : null}

          {rendered && !error && device === "desktop" ? (
            <div className="flex min-h-[24rem] flex-1 flex-col overflow-hidden rounded-lg border">
              <HtmlFrame
                html={rendered.html}
                title={`Aperçu de ${source.name} sur ordinateur`}
                className="min-h-0 flex-1"
              />
            </div>
          ) : null}
          {rendered && !error && device === "mobile" ? (
            <PhoneFrame>
              <p className="truncate border-b bg-muted/50 px-4 py-2 text-sm">
                <span className="font-medium">{rendered.subject || "Sans objet"}</span>
              </p>
              <HtmlFrame html={rendered.html} title={`Aperçu de ${source.name} sur téléphone`} className="h-[640px]" />
            </PhoneFrame>
          ) : null}
        </div>

        <DialogFooter className="m-0 rounded-b-xl">
          <DialogClose asChild>
            <Button type="button" variant="outline" className="cursor-pointer max-md:h-11">
              Fermer
            </Button>
          </DialogClose>
          {canWrite ? (
            <Button type="button" className="cursor-pointer max-md:h-11" disabled={isUsing} onClick={() => void use()}>
              {isUsing ? <Spinner aria-label="Création du brouillon en cours" /> : <SquarePen />}
              Utiliser ce Modèle
            </Button>
          ) : null}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
