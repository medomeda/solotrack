"use client";

import { useEffect, useRef, useState } from "react";

import { CircleAlert, Monitor, ShieldCheck, Smartphone } from "lucide-react";

import { PhoneFrame } from "@/app/(dashboard)/lead-magnets/quiz/[id]/_components/phone-frame";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { sanitizeEmailContent } from "@/lib/email-blocks";
import { describeEmailError } from "@/lib/email-ui";
import { cn } from "@/lib/utils";
import { renderCampaignPreviewAction } from "@/server/actions/email-campaigns";
import { type EmailContent, emailContentSchema } from "@/server/schemas/email-content";

const PREVIEW_DELAY_MS = 600;

export type PreviewDevice = "desktop" | "mobile";

type Rendered = { subject: string; html: string };

/** Rendu HTML d'un e-mail dans un cadre isolé : sans script, sans accès à l'application (sandbox vide), jamais injecté dans la page. */
export function HtmlFrame({ html, title, className }: { html: string; title: string; className?: string }) {
  return (
    <iframe
      title={title}
      sandbox=""
      referrerPolicy="no-referrer"
      srcDoc={html}
      className={cn("block w-full border-0 bg-card", className)}
    />
  );
}

type EmailPreviewProps = {
  subject: string;
  previewText: string;
  content: EmailContent;
  /** Seuls les éditeurs et administrateurs peuvent demander le rendu au serveur. */
  isAvailable: boolean;
};

/** Aperçu ordinateur et téléphone de la Campagne en cours d'écriture, avec le pied de page légal du serveur. */
export function EmailPreview({ subject, previewText, content, isAvailable }: EmailPreviewProps) {
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  const [rendered, setRendered] = useState<Rendered | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(isAvailable);
  const [retryCount, setRetryCount] = useState(0);
  const requestId = useRef(0);

  const clean = sanitizeEmailContent(content);
  const isContentValid = emailContentSchema.safeParse(clean).success;
  const key = JSON.stringify([subject, previewText, clean]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: `key` résume subject, previewText et contenu
  useEffect(() => {
    if (!isAvailable || !isContentValid) {
      setIsLoading(false);
      return;
    }
    const current = ++requestId.current;
    setIsLoading(true);
    const timer = setTimeout(async () => {
      const result = await renderCampaignPreviewAction({
        subject,
        previewText: previewText.trim() ? previewText : null,
        content: clean,
        contactId: null,
      });
      if (current !== requestId.current) return;
      setIsLoading(false);
      if (result.success) {
        setRendered({ subject: result.data.subject, html: result.data.html });
        setError(null);
      } else {
        setError(describeEmailError(result));
      }
    }, PREVIEW_DELAY_MS);
    return () => clearTimeout(timer);
  }, [key, isAvailable, isContentValid, retryCount]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-semibold text-base leading-6">Aperçu</h2>
        <div className="inline-flex items-center rounded-md bg-muted p-0.5">
          <ToggleGroup
            type="single"
            spacing={0}
            value={device}
            onValueChange={(value) => (value ? setDevice(value as PreviewDevice) : undefined)}
            aria-label="Format de l'aperçu"
            className="gap-0.5"
          >
            <ToggleGroupItem
              value="desktop"
              aria-label="Ordinateur"
              className="h-11 cursor-pointer gap-1.5 px-3 text-xs data-[state=on]:bg-card data-[state=on]:ring-1 data-[state=on]:ring-border sm:h-7 sm:px-2.5"
            >
              <Monitor className="size-3.5" strokeWidth={1.75} aria-hidden />
              Ordinateur
            </ToggleGroupItem>
            <ToggleGroupItem
              value="mobile"
              aria-label="Mobile"
              className="h-11 cursor-pointer gap-1.5 px-3 text-xs data-[state=on]:bg-card data-[state=on]:ring-1 data-[state=on]:ring-border sm:h-7 sm:px-2.5"
            >
              <Smartphone className="size-3.5" strokeWidth={1.75} aria-hidden />
              Mobile
            </ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>

      {!isAvailable ? (
        <p className="rounded-md border border-dashed px-4 py-8 text-center text-muted-foreground text-sm">
          L'aperçu est réservé aux éditeurs et aux administrateurs.
        </p>
      ) : (
        <>
          {!isContentValid ? (
            <p role="status" className="flex items-start gap-2 text-sm text-warning">
              <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
              Aperçu en pause : corrigez d'abord le lien signalé dans le contenu.
            </p>
          ) : null}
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
          ) : null}

          {rendered === null ? (
            isLoading ? (
              <Skeleton className="h-[34rem] w-full" aria-label="Chargement de l'aperçu" />
            ) : (
              <p className="rounded-md border border-dashed px-4 py-8 text-center text-muted-foreground text-sm">
                Ajoutez un bloc pour voir l'aperçu de votre e-mail.
              </p>
            )
          ) : device === "desktop" ? (
            <div className={cn("overflow-hidden rounded-lg border", isLoading && "opacity-70 transition-opacity")}>
              <p className="truncate border-b bg-muted/50 px-4 py-2 text-sm">
                <span className="text-muted-foreground">Objet : </span>
                <span className="font-medium">{rendered.subject || "Sans objet"}</span>
              </p>
              <HtmlFrame html={rendered.html} title="Aperçu de l'e-mail sur ordinateur" className="h-[40rem]" />
            </div>
          ) : (
            <div className={cn(isLoading && "opacity-70 transition-opacity")}>
              <PhoneFrame>
                <p className="truncate border-b bg-muted/50 px-4 py-2 text-sm">
                  <span className="font-medium">{rendered.subject || "Sans objet"}</span>
                </p>
                <HtmlFrame html={rendered.html} title="Aperçu de l'e-mail sur téléphone" className="h-[640px]" />
              </PhoneFrame>
            </div>
          )}
          <p className="flex items-start gap-2 text-muted-foreground text-xs">
            <ShieldCheck className="mt-0.5 size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
            Le pied de page légal (identité, raison de la réception, lien de désinscription) est ajouté automatiquement
            à chaque e-mail : il ne peut ni être modifié ni être retiré.
          </p>
        </>
      )}
    </div>
  );
}
