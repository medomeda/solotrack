"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { CircleAlert, Lock, Send } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Spinner } from "@/components/ui/spinner";
import { type DraftIssue, describeEmailError, formatNumber, plural } from "@/lib/email-ui";
import { launchCampaignAction } from "@/server/actions/email-campaigns";
import type { RecipientPreview } from "@/server/services/email-campaigns";
import type { EmailSettingsView } from "@/server/services/email-settings";

import { RecipientSummary } from "./recipient-summary";
import type { TargetState } from "./recipients-step";

type SendStepProps = {
  campaignId: string;
  name: string;
  subject: string;
  settings: EmailSettingsView;
  issues: DraftIssue[];
  target: TargetState;
  selectionCount: number;
  /** Droit `send` : l'admin seul lance l'envoi. */
  canSend: boolean;
  isReadOnly: boolean;
  /** Enregistre les modifications en attente avant le lancement. */
  flush: () => Promise<unknown>;
  onGoToIssue: (issue: DraftIssue) => void;
};

/** Étape « Envoi » : contrôles, récapitulatif « N destinataires, M exclus », confirmation puis lancement (admin). */
export function SendStep({
  campaignId,
  name,
  subject,
  settings,
  issues,
  target,
  selectionCount,
  canSend,
  isReadOnly,
  flush,
  onGoToIssue,
}: SendStepProps) {
  const router = useRouter();
  const [summary, setSummary] = useState<RecipientPreview | null>(null);
  const [isConfirmed, setIsConfirmed] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [reloadToken, setReloadToken] = useState(0);

  const recipientCount = summary?.recipientCount ?? 0;
  const canLaunch = canSend && !isReadOnly && issues.length === 0 && recipientCount > 0 && isConfirmed && !isPending;

  async function launch() {
    if (!canLaunch || !summary) return;
    setIsPending(true);
    setError(null);
    await flush();
    const result = await launchCampaignAction({ campaignId, expectedRecipientCount: summary.recipientCount });
    if (result.success) {
      toast.success("Envoi lancé : suivez l'avancement sur cette page");
      router.refresh();
      return;
    }
    setIsPending(false);
    setIsConfirmed(false);
    setError(describeEmailError(result));
    if (result.details?.reason === "count_changed") setReloadToken((token) => token + 1);
    if (result.details?.reason === "already_launched") router.refresh();
  }

  const senderLabel = settings.isComplete
    ? `${settings.senderName} (réponses à ${settings.replyToEmail})`
    : "À compléter dans Paramètres > Expéditeur";

  return (
    <div className="space-y-8">
      {issues.length > 0 ? (
        <section
          aria-label="Problèmes à corriger"
          className="space-y-3 rounded-lg border border-warning/40 bg-warning-subtle p-4"
        >
          <h3 className="flex items-center gap-2 font-semibold text-base text-warning">
            <CircleAlert className="size-4" strokeWidth={1.75} aria-hidden />
            {issues.length} {plural(issues.length, "point à corriger", "points à corriger")} avant l'envoi
          </h3>
          <ul className="space-y-1">
            {issues.map((issue) => (
              <li key={issue.message} className="flex flex-wrap items-center gap-x-3 text-sm">
                <span>{issue.message}</span>
                {issue.step === "envoi" ? (
                  <Link
                    href="/parametres/expediteur"
                    className="inline-flex min-h-11 cursor-pointer items-center text-primary underline underline-offset-4 sm:min-h-0"
                  >
                    Ouvrir Paramètres &gt; Expéditeur
                  </Link>
                ) : (
                  <button
                    type="button"
                    className="inline-flex min-h-11 cursor-pointer items-center text-primary underline underline-offset-4 sm:min-h-0"
                    onClick={() => onGoToIssue(issue)}
                  >
                    Corriger
                  </button>
                )}
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-label="Récapitulatif" className="space-y-4">
        <h3 className="font-semibold text-base">Récapitulatif</h3>
        <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-[10rem_minmax(0,1fr)]">
          <dt className="text-muted-foreground">Campagne</dt>
          <dd className="font-medium">{name || "Sans nom"}</dd>
          <dt className="text-muted-foreground">Expéditeur</dt>
          <dd data-testid="recap-sender" className="break-words">
            {senderLabel}
          </dd>
          <dt className="text-muted-foreground">Objet</dt>
          <dd data-testid="recap-subject" className="break-words font-medium">
            {subject || "Aucun objet"}
          </dd>
        </dl>
        {target.mode ? (
          <RecipientSummary
            campaignId={campaignId}
            refreshKey={`${target.mode}:${target.segmentId ?? ""}:${target.tagIds.join(",")}:${selectionCount}`}
            showList
            isSingleContact={target.mode === "selection" && selectionCount === 1}
            onLoaded={setSummary}
            reloadToken={reloadToken}
          />
        ) : (
          <p className="text-muted-foreground text-sm">Choisissez d'abord à qui envoyer cette campagne.</p>
        )}
      </section>

      {canSend && !isReadOnly ? (
        <section aria-label="Confirmation" className="space-y-4 border-t pt-6">
          <div className="flex items-start gap-3">
            <Checkbox
              id="confirm-send"
              className="mt-1 cursor-pointer"
              checked={isConfirmed}
              disabled={recipientCount === 0}
              onCheckedChange={(checked) => setIsConfirmed(checked === true)}
            />
            <Label htmlFor="confirm-send" className="cursor-pointer font-normal text-sm leading-6">
              Je confirme l'envoi à {formatNumber(recipientCount)}{" "}
              {plural(recipientCount, "destinataire", "destinataires")}. Le contenu et la liste des destinataires seront
              figés : ils ne pourront plus être modifiés.
            </Label>
          </div>
          {error ? (
            <p role="alert" className="flex items-start gap-2 text-destructive text-sm">
              <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
              {error}
            </p>
          ) : null}
          <Button
            type="button"
            className="cursor-pointer max-md:h-11"
            disabled={!canLaunch}
            onClick={() => void launch()}
          >
            {isPending ? <Spinner aria-label="Lancement en cours" /> : <Send />}
            Envoyer à {formatNumber(recipientCount)} {plural(recipientCount, "destinataire", "destinataires")}
          </Button>
        </section>
      ) : (
        <p className="flex items-start gap-2 rounded-md bg-muted px-4 py-3 text-sm">
          <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          <span>
            {isReadOnly
              ? "Vous consultez cette campagne en lecture seule."
              : "Seul un administrateur peut lancer l'envoi. Votre brouillon est prêt : demandez-lui de le relire puis de l'envoyer."}
          </span>
        </p>
      )}
    </div>
  );
}
