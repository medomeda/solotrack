"use client";

import { useState } from "react";

import Link from "next/link";

import { FlaskConical, Send } from "lucide-react";
import { toast } from "sonner";

import { HtmlFrame } from "@/components/emails/html-frame";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { describeEmailError, describeSequenceError } from "@/lib/email-ui";
import { cn } from "@/lib/utils";
import { sendTestEmailAction } from "@/server/actions/email-campaigns";
import { sendSequenceStepTestAction } from "@/server/actions/email-sequences";

type SimulatedResult = { recipientMasked: string; subject: string; html: string };

/** Ce dont on envoie le test : une Campagne, ou un e-mail d'une Séquence (version enregistrée). */
export type TestEmailTarget = { campaignId: string } | { sequenceId: string; stepId: string };

/**
 * « M'envoyer un test » : enregistre le brouillon, puis envoie à l'adresse de l'utilisateur connecté (jamais à une adresse
 * saisie). En mode simulé, le rendu est affiché ici : aucun e-mail réel n'est parti. Partagé par l'éditeur de Campagne
 * et les e-mails de Séquence.
 */
export function TestEmailButton({
  target,
  flush,
  isDisabled,
  size = "default",
  label = "M'envoyer un test",
}: {
  target: TestEmailTarget;
  /** Enregistre les modifications en attente avant l'envoi du test. */
  flush?: () => Promise<unknown>;
  isDisabled: boolean;
  size?: "default" | "sm";
  label?: string;
}) {
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<{ message: string; isSenderIssue: boolean } | null>(null);
  const [simulated, setSimulated] = useState<SimulatedResult | null>(null);

  async function send() {
    if (isPending) return;
    setIsPending(true);
    setError(null);
    await flush?.();
    const result =
      "campaignId" in target
        ? await sendTestEmailAction({ campaignId: target.campaignId })
        : await sendSequenceStepTestAction({ sequenceId: target.sequenceId, stepId: target.stepId });
    setIsPending(false);
    if (!result.success) {
      setError({
        message: "campaignId" in target ? describeEmailError(result) : describeSequenceError(result),
        isSenderIssue: result.details?.reason === "sender_incomplete",
      });
      return;
    }
    if (result.data.rendered) {
      setSimulated({
        recipientMasked: result.data.recipientMasked,
        subject: result.data.rendered.subject,
        html: result.data.rendered.html,
      });
      return;
    }
    toast.success(`Test envoyé à ${result.data.recipientMasked}`);
  }

  return (
    <div className="flex flex-col items-start gap-1">
      <Button
        type="button"
        variant="outline"
        size={size}
        className={cn("cursor-pointer", size === "sm" && "max-md:h-11")}
        disabled={isDisabled || isPending}
        onClick={() => void send()}
      >
        {isPending ? <Spinner aria-label="Envoi du test en cours" /> : <Send />}
        {label}
      </Button>
      {error ? (
        <p role="alert" className="max-w-72 text-destructive text-xs">
          {error.message}{" "}
          {error.isSenderIssue ? (
            <Link href="/parametres/expediteur" className="cursor-pointer underline underline-offset-4">
              Ouvrir Paramètres &gt; Expéditeur
            </Link>
          ) : null}
        </p>
      ) : null}

      <Dialog open={simulated !== null} onOpenChange={(open) => (open ? undefined : setSimulated(null))}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <FlaskConical className="size-4" strokeWidth={1.75} aria-hidden />
              E-mail de test (simulé)
            </DialogTitle>
            <DialogDescription>
              Mode simulé : aucun e-mail réel n'est parti. Voici le message tel que {simulated?.recipientMasked}{" "}
              l'aurait reçu, pied de page légal compris.
            </DialogDescription>
          </DialogHeader>
          {simulated ? (
            <div className="overflow-hidden rounded-lg border">
              <p data-testid="simulated-subject" className="border-b bg-muted/50 px-4 py-2 text-sm">
                <span className="text-muted-foreground">Objet : </span>
                <span className="font-medium">{simulated.subject}</span>
              </p>
              <HtmlFrame html={simulated.html} title="Rendu de l'e-mail de test" className="h-[28rem]" />
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}
