"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Ban, BookmarkPlus, Copy, RotateCcw, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { ConfirmDialog } from "@/components/lead-magnets/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { describeEmailError, formatNumber, plural } from "@/lib/email-ui";
import {
  cancelCampaignAction,
  relaunchDispatchAction,
  retryFailedMessagesAction,
} from "@/server/actions/email-campaigns";

import { deletionDescription, useCampaignActions } from "../../_components/campaign-row-actions";
import { SaveAsTemplateDialog } from "../../_components/save-as-template-dialog";

type TrackingActionsProps = {
  campaignId: string;
  name: string;
  status: string;
  pendingCount: number;
  failedCount: number;
  canWrite: boolean;
  /** Droit `send` : annuler et renvoyer les échecs. */
  canSend: boolean;
  /** Droit `delete` : supprimer. */
  canDelete: boolean;
};

/** Actions de la page de suivi : dupliquer, annuler le reste, renvoyer les échecs, supprimer (selon le rôle et l'état). */
export function TrackingActions({
  campaignId,
  name,
  status,
  pendingCount,
  failedCount,
  canWrite,
  canSend,
  canDelete,
}: TrackingActionsProps) {
  const router = useRouter();
  const actions = useCampaignActions({ id: campaignId, name, status });
  const [isCancelOpen, setIsCancelOpen] = useState(false);
  const [isSaveTemplateOpen, setIsSaveTemplateOpen] = useState(false);
  const [isBusy, setIsBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function cancel() {
    setIsBusy(true);
    setError(null);
    const result = await cancelCampaignAction({ campaignId });
    setIsBusy(false);
    if (result.success) {
      setIsCancelOpen(false);
      toast.success(
        `Envoi annulé : ${formatNumber(result.data.cancelledMessages)} ${plural(result.data.cancelledMessages, "message retiré", "messages retirés")} de la file`,
      );
      router.refresh();
    } else {
      setError(describeEmailError(result));
    }
  }

  async function retry() {
    setIsBusy(true);
    const result = await retryFailedMessagesAction({ campaignId });
    setIsBusy(false);
    if (result.success) {
      toast.success(
        `${formatNumber(result.data.requeued)} ${plural(result.data.requeued, "échec remis", "échecs remis")} en file d'envoi`,
      );
      router.refresh();
    } else {
      toast.error(describeEmailError(result));
    }
  }

  /** Relance sans attendre la reprise automatique (2 puis 10 min, puis exécution planifiée) ; l'envoi part après la réponse. */
  async function relaunch() {
    setIsBusy(true);
    const result = await relaunchDispatchAction({ campaignId });
    setIsBusy(false);
    if (result.success) {
      toast.success(
        result.data.pending > 0
          ? `Envoi relancé pour ${formatNumber(result.data.pending)} ${plural(result.data.pending, "message en attente", "messages en attente")}`
          : "Aucun message en attente à relancer",
      );
      // L'envoi part juste après la réponse : on relit l'état deux fois, à quelques secondes d'écart
      router.refresh();
      window.setTimeout(() => router.refresh(), 4000);
      window.setTimeout(() => router.refresh(), 10000);
    } else {
      toast.error(describeEmailError(result));
    }
  }

  const isSending = status === "sending";

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canWrite ? (
        <Button
          type="button"
          variant="outline"
          className="cursor-pointer"
          disabled={actions.isPending}
          onClick={() => void actions.duplicate()}
        >
          <Copy />
          Dupliquer
        </Button>
      ) : null}
      {canWrite ? (
        <Button type="button" variant="outline" className="cursor-pointer" onClick={() => setIsSaveTemplateOpen(true)}>
          <BookmarkPlus />
          Enregistrer comme Modèle
        </Button>
      ) : null}
      {canSend && failedCount > 0 && status !== "cancelled" ? (
        <Button
          type="button"
          variant="outline"
          className="cursor-pointer"
          disabled={isBusy}
          onClick={() => void retry()}
        >
          {isBusy ? <Spinner aria-label="Traitement en cours" /> : <RotateCcw />}
          Renvoyer les échecs
        </Button>
      ) : null}
      {canSend && isSending && pendingCount > 0 ? (
        <Button type="button" className="cursor-pointer" disabled={isBusy} onClick={() => void relaunch()}>
          {isBusy ? <Spinner aria-label="Traitement en cours" /> : <Send />}
          Relancer l'envoi
        </Button>
      ) : null}
      {canSend && isSending && pendingCount > 0 ? (
        <Button
          type="button"
          variant="outline"
          className="cursor-pointer"
          onClick={() => {
            setError(null);
            setIsCancelOpen(true);
          }}
        >
          <Ban />
          Annuler l'envoi
        </Button>
      ) : null}
      {canDelete && !isSending ? (
        <Button
          type="button"
          variant="outline"
          className="cursor-pointer text-destructive hover:bg-destructive/10 hover:text-destructive"
          onClick={actions.openDelete}
        >
          <Trash2 />
          Supprimer
        </Button>
      ) : null}

      <ConfirmDialog
        open={isCancelOpen}
        onOpenChange={setIsCancelOpen}
        title="Annuler l'envoi ?"
        description={`${formatNumber(pendingCount)} ${plural(pendingCount, "message en attente sera retiré", "messages en attente seront retirés")} de la file. Les messages déjà partis ne se rappellent pas.`}
        confirmLabel="Annuler l'envoi"
        isPending={isBusy}
        errorMessage={error}
        onConfirm={() => void cancel()}
      />
      <DeleteConfirmationDialog
        open={actions.isDeleteOpen}
        onOpenChange={actions.setIsDeleteOpen}
        title="Supprimer cette campagne ?"
        description={deletionDescription(name, false)}
        confirmLabel="Supprimer définitivement"
        isPending={actions.isPending}
        errorMessage={actions.error}
        onConfirm={() => void actions.confirmDelete("/emails/campagnes")}
      />
      {canWrite ? (
        <SaveAsTemplateDialog
          campaignId={campaignId}
          defaultName={name}
          open={isSaveTemplateOpen}
          onOpenChange={setIsSaveTemplateOpen}
        />
      ) : null}
    </div>
  );
}
