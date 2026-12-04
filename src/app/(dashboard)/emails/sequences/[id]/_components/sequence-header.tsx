"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { ArrowLeft, Pause, Pencil, Play, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { SequenceStatusBadge } from "@/components/emails/sequence-status-badge";
import { ConfirmDialog } from "@/components/lead-magnets/confirm-dialog";
import { Button } from "@/components/ui/button";
import { describeSequenceError, formatDateTime, formatNumber, plural } from "@/lib/email-ui";
import { deleteSequenceAction, pauseSequenceAction } from "@/server/actions/email-sequences";
import type { SequenceDetail } from "@/server/services/email-sequences";

import { ActivationDialog } from "./activation-dialog";
import { SEQUENCE_ANCHORS } from "./issue-target";
import { RenameSequenceDialog } from "./rename-sequence-dialog";

type HeaderSequence = Pick<
  SequenceDetail,
  "id" | "name" | "status" | "pausedReason" | "trigger" | "activation" | "engagement" | "activatedAt" | "pausedAt"
>;

function deletionDescription(activeCount: number): string {
  const enrolled =
    activeCount > 0
      ? `${formatNumber(activeCount)} ${plural(activeCount, "inscrit en cours ne recevra", "inscrits en cours ne recevront")} plus rien ; `
      : "";
  return `Cette action est définitive : ${enrolled}les e-mails de la Séquence et leurs statistiques seront supprimés. L'historique des contacts (Activités) est conservé.`;
}

/**
 * En-tête du parcours : nom (renommable), statut, actions selon le rôle. Activer, mettre en pause, réactiver : admin
 * (droit `send`) ; supprimer : admin (droit `delete`) ; renommer : éditeur et admin.
 */
export function SequenceHeader({
  sequence,
  canWrite,
  canSend,
  canDelete,
}: {
  sequence: HeaderSequence;
  canWrite: boolean;
  canSend: boolean;
  canDelete: boolean;
}) {
  const router = useRouter();
  const [isRenameOpen, setIsRenameOpen] = useState(false);
  const [isActivationOpen, setIsActivationOpen] = useState(false);
  const [isPauseOpen, setIsPauseOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const activeCount = sequence.engagement.enrollments.active;

  async function pause() {
    if (isPending) return;
    setIsPending(true);
    setError(null);
    const result = await pauseSequenceAction({ sequenceId: sequence.id });
    setIsPending(false);
    if (!result.success) {
      setError(describeSequenceError(result));
      if (result.code === "DUPLICATE" || result.code === "VALIDATION") router.refresh();
      return;
    }
    setIsPauseOpen(false);
    toast.success("Séquence mise en pause");
    router.refresh();
  }

  async function remove() {
    if (isPending) return;
    setIsPending(true);
    setError(null);
    const result = await deleteSequenceAction({ sequenceId: sequence.id });
    if (!result.success) {
      setIsPending(false);
      setError(describeSequenceError(result));
      return;
    }
    toast.success("Séquence supprimée");
    router.push("/emails/sequences");
  }

  const statusDetail =
    sequence.status === "active"
      ? `Active depuis le ${formatDateTime(sequence.activatedAt)}`
      : sequence.status === "paused"
        ? `En pause depuis le ${formatDateTime(sequence.pausedAt)}`
        : "Brouillon : personne n'est inscrit tant qu'elle n'est pas activée";

  return (
    <div className="space-y-4">
      <Link
        href="/emails/sequences"
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground sm:min-h-0"
      >
        <ArrowLeft className="size-4" strokeWidth={1.75} />
        Séquences
      </Link>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <p className="text-muted-foreground text-xs">Séquence</p>
          <div className="flex items-start gap-1">
            <h1 className="min-w-0 break-words font-semibold text-3xl leading-9">{sequence.name}</h1>
            {canWrite ? (
              <Button
                id={SEQUENCE_ANCHORS.name}
                type="button"
                variant="ghost"
                size="icon-sm"
                className="mt-1 shrink-0 cursor-pointer max-md:size-11"
                aria-label="Renommer la Séquence"
                title="Renommer"
                onClick={() => setIsRenameOpen(true)}
              >
                <Pencil />
              </Button>
            ) : null}
          </div>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
            <SequenceStatusBadge status={sequence.status} pausedReason={sequence.pausedReason} />
            <span className="text-muted-foreground text-sm">{statusDetail}</span>
          </div>
        </div>

        {canSend || canDelete ? (
          <div className="flex flex-wrap items-center gap-2">
            {canDelete ? (
              <Button
                type="button"
                variant="outline"
                className="cursor-pointer text-destructive hover:text-destructive"
                onClick={() => {
                  setError(null);
                  setIsDeleteOpen(true);
                }}
              >
                <Trash2 />
                Supprimer
              </Button>
            ) : null}
            {canSend && sequence.status === "active" ? (
              <Button
                type="button"
                variant="outline"
                className="cursor-pointer"
                onClick={() => {
                  setError(null);
                  setIsPauseOpen(true);
                }}
              >
                <Pause />
                Mettre en pause
              </Button>
            ) : null}
            {canSend && sequence.status !== "active" ? (
              <Button type="button" className="cursor-pointer" onClick={() => setIsActivationOpen(true)}>
                <Play />
                {sequence.status === "paused" ? "Réactiver" : "Activer"}
              </Button>
            ) : null}
          </div>
        ) : null}
      </header>

      {canWrite ? (
        <RenameSequenceDialog
          sequenceId={sequence.id}
          currentName={sequence.name}
          open={isRenameOpen}
          onOpenChange={setIsRenameOpen}
        />
      ) : null}
      {canSend ? (
        <ActivationDialog sequence={sequence} open={isActivationOpen} onOpenChange={setIsActivationOpen} />
      ) : null}
      <ConfirmDialog
        open={isPauseOpen}
        onOpenChange={setIsPauseOpen}
        title={`Mettre en pause « ${sequence.name} » ?`}
        description="Tant qu'elle est en pause, plus personne n'est inscrit et aucun e-mail ne part. Vous pourrez la modifier, puis la réactiver : les inscrits reprendront là où ils en étaient, sans rafale."
        confirmLabel="Mettre en pause"
        isPending={isPending}
        errorMessage={error}
        onConfirm={() => void pause()}
      />
      <DeleteConfirmationDialog
        open={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
        title={`Supprimer la Séquence « ${sequence.name} » ?`}
        description={deletionDescription(activeCount)}
        confirmLabel="Supprimer définitivement"
        isPending={isPending}
        errorMessage={error}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
