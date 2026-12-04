"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { ArrowDown, ArrowUp, CircleAlert, Eye, Mail, MoreHorizontal, Pencil, Trash2 } from "lucide-react";
import { toast } from "sonner";

import { DeleteConfirmationDialog } from "@/components/delete-confirmation-dialog";
import { TestEmailButton } from "@/components/emails/test-email-button";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { SequenceIssue } from "@/lib/email-sequence-rules";
import { describeSequenceError, formatNumber, formatRate, plural } from "@/lib/email-ui";
import { deleteSequenceStepAction, moveSequenceStepAction } from "@/server/actions/email-sequences";
import type { SequenceStepView } from "@/server/services/email-sequences";
import type { SequenceStepEngagement } from "@/server/services/email-stats";

import { StepPreviewDialog } from "./step-preview-dialog";

/** Chiffres d'un e-mail : mêmes définitions que la page d'une Campagne (taux sur les délivrés, « — » si nul). */
function StepStats({ stats }: { stats: SequenceStepEngagement }) {
  const items = [
    { label: "Envoyés", value: formatNumber(stats.sent), detail: null },
    { label: "Délivrés", value: formatNumber(stats.delivered), detail: formatRate(stats.deliveredRate) },
    { label: "Clics", value: formatNumber(stats.uniqueClicks), detail: formatRate(stats.clickRate) },
    { label: "Désinscriptions", value: formatNumber(stats.unsubscribed), detail: formatRate(stats.unsubscribeRate) },
  ];
  return (
    <div className="space-y-2 border-t pt-3">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        {items.map((item) => (
          <div key={item.label}>
            <dt className="text-muted-foreground text-xs">{item.label}</dt>
            <dd className="font-medium text-sm tabular-nums">
              {item.value}
              {item.detail ? (
                <span className="ml-1.5 font-normal text-muted-foreground text-xs">{item.detail}</span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      {stats.abandoned > 0 ? (
        <p className="text-muted-foreground text-xs">
          {formatNumber(stats.abandoned)} {plural(stats.abandoned, "envoi abandonné", "envois abandonnés")} : plus de 7
          jours de retard (pause ou plafond).
        </p>
      ) : null}
    </div>
  );
}

/**
 * Carte d'un e-mail du parcours : objet, problèmes à corriger, statistiques, actions. Modifier, déplacer et supprimer :
 * éditeur et admin, Séquence en brouillon ou en pause ; déplacer : seulement si elle n'a jamais été activée.
 */
export function StepCard({
  sequenceId,
  step,
  index,
  count,
  stats,
  issues,
  hasBeenActivated,
  canWrite,
  isEditable,
  isReorderLocked,
  senderComplete,
}: {
  sequenceId: string;
  step: SequenceStepView;
  index: number;
  count: number;
  stats: SequenceStepEngagement | undefined;
  issues: readonly SequenceIssue[];
  hasBeenActivated: boolean;
  canWrite: boolean;
  isEditable: boolean;
  isReorderLocked: boolean;
  senderComplete: boolean;
}) {
  const router = useRouter();
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const position = index + 1;
  const canEdit = canWrite && isEditable;
  const canMove = canEdit && !isReorderLocked && count > 1;
  const editorHref = `/emails/sequences/${sequenceId}/e-mails/${step.id}`;

  async function move(direction: "up" | "down") {
    if (isPending) return;
    setIsPending(true);
    const result = await moveSequenceStepAction({ sequenceId, stepId: step.id, direction });
    setIsPending(false);
    if (!result.success) {
      toast.error(describeSequenceError(result, "Cet e-mail n'existe plus : rechargez la page."));
    }
    router.refresh();
  }

  async function remove() {
    if (isPending) return;
    setIsPending(true);
    setDeleteError(null);
    const result = await deleteSequenceStepAction({ sequenceId, stepId: step.id });
    setIsPending(false);
    if (!result.success) {
      setDeleteError(describeSequenceError(result, "Cet e-mail n'existe plus : rechargez la page."));
      return;
    }
    setIsDeleteOpen(false);
    const cancelled = result.data.cancelledMessages;
    toast.success(
      cancelled > 0
        ? `E-mail supprimé : ${formatNumber(cancelled)} ${plural(cancelled, "envoi programmé annulé", "envois programmés annulés")}`
        : "E-mail supprimé",
    );
    router.refresh();
  }

  return (
    <article
      aria-labelledby={`step-${step.id}-title`}
      className="space-y-3 rounded-lg border bg-card p-4"
      data-testid="sequence-step"
    >
      <div className="flex items-start gap-3">
        <Mail className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
        <div className="min-w-0 flex-1">
          <p className="text-muted-foreground text-xs">E-mail {position}</p>
          <h3 id={`step-${step.id}-title`} className="break-words font-medium text-sm">
            {step.subject.trim() ? step.subject : <span className="text-muted-foreground">Sans objet</span>}
          </h3>
          {step.previewText ? <p className="truncate text-muted-foreground text-xs">{step.previewText}</p> : null}
        </div>
        {canMove || canEdit ? (
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon-sm"
                className="shrink-0 cursor-pointer max-md:size-11"
                aria-label={`Autres actions sur l'e-mail ${position}`}
                disabled={isPending}
              >
                <MoreHorizontal />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-52">
              {canMove ? (
                <>
                  <DropdownMenuItem className="cursor-pointer" disabled={index === 0} onSelect={() => void move("up")}>
                    <ArrowUp />
                    Monter
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className="cursor-pointer"
                    disabled={index === count - 1}
                    onSelect={() => void move("down")}
                  >
                    <ArrowDown />
                    Descendre
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                </>
              ) : null}
              <DropdownMenuItem
                variant="destructive"
                className="cursor-pointer"
                onSelect={() => {
                  setDeleteError(null);
                  setIsDeleteOpen(true);
                }}
              >
                <Trash2 />
                Supprimer
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </div>

      {canWrite && issues.length > 0 ? (
        <p className="flex items-start gap-2 text-sm text-warning">
          <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          <span>
            {formatNumber(issues.length)} {plural(issues.length, "point à corriger", "points à corriger")} avant
            l'activation.{" "}
            <Link href={editorHref} className="cursor-pointer underline underline-offset-4">
              Voir dans l'éditeur
            </Link>
          </span>
        </p>
      ) : null}

      {hasBeenActivated && stats ? (
        <StepStats stats={stats} />
      ) : (
        <p className="border-t pt-3 text-muted-foreground text-xs">Les statistiques apparaîtront après l'activation.</p>
      )}

      <div className="flex flex-wrap gap-2">
        <Button asChild variant="outline" size="sm" className="cursor-pointer max-md:h-11">
          <Link href={editorHref}>
            <Pencil />
            {canEdit ? "Modifier" : "Ouvrir"}
          </Link>
        </Button>
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="cursor-pointer max-md:h-11"
          onClick={() => setIsPreviewOpen(true)}
        >
          <Eye />
          Aperçu
        </Button>
        {canWrite ? (
          <TestEmailButton target={{ sequenceId, stepId: step.id }} isDisabled={!senderComplete} size="sm" />
        ) : null}
      </div>

      <StepPreviewDialog
        sequenceId={sequenceId}
        stepId={step.id}
        position={position}
        open={isPreviewOpen}
        onOpenChange={setIsPreviewOpen}
      />
      <DeleteConfirmationDialog
        open={isDeleteOpen}
        onOpenChange={setIsDeleteOpen}
        title={`Supprimer l'e-mail ${position} ?`}
        description={
          hasBeenActivated
            ? "Il ne partira plus : les inscrits qui ne l'ont pas encore reçu passeront directement à l'e-mail suivant. Ses statistiques passées restent comptées."
            : "Cette action est définitive : l'objet et le contenu de cet e-mail seront perdus."
        }
        isPending={isPending}
        errorMessage={deleteError}
        onConfirm={() => void remove()}
      />
    </article>
  );
}
