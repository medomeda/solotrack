"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Clock, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { EMAIL_SEQUENCE_STEPS_MAX } from "@/db/constants";
import { describeDelay } from "@/lib/email-sequence-rules";
import { describeSequenceError } from "@/lib/email-ui";
import { cn } from "@/lib/utils";
import { addSequenceStepAction } from "@/server/actions/email-sequences";
import type { TagOption } from "@/server/services/contact-types";
import type { SequenceDetail } from "@/server/services/email-sequences";

import { SEQUENCE_ANCHORS } from "./issue-target";
import { StepCard } from "./step-card";
import { type QuizChoice, TriggerCard } from "./trigger-card";

function Connector() {
  return <span aria-hidden className="ml-6 block h-4 w-px bg-border" />;
}

/** Pastille d'attente avant un e-mail : « Immédiatement… » ou « Attendre 2 jours, envoi à 9 h ». */
function WaitPill({ delayDays, sendHour, isFirst }: { delayDays: number; sendHour: number; isFirst: boolean }) {
  const label =
    delayDays > 0
      ? describeDelay(delayDays, sendHour)
      : isFirst
        ? "Immédiatement après l'inscription"
        : "Immédiatement après l'e-mail précédent";
  return (
    <p className="ml-3 flex w-fit items-center gap-1.5 rounded-full border bg-background px-3 py-1 text-muted-foreground text-xs">
      <Clock className="size-3.5" strokeWidth={1.75} aria-hidden />
      {label}
    </p>
  );
}

/**
 * Parcours vertical d'une Séquence (direction de la maquette, sans nœud « Action ») : déclencheur, puis pour chaque
 * e-mail son attente et sa carte. « Ajouter un e-mail » entre deux cartes et à la fin (brouillon ou pause).
 */
export function SequenceFlow({
  sequence,
  tags,
  quizzes,
  canWrite,
  senderComplete,
}: {
  sequence: SequenceDetail;
  tags: readonly TagOption[];
  quizzes: readonly QuizChoice[];
  canWrite: boolean;
  senderComplete: boolean;
}) {
  const router = useRouter();
  const [pendingAfter, setPendingAfter] = useState<string | null>(null);
  const canEdit = canWrite && sequence.isEditable;
  const isFull = sequence.steps.length >= EMAIL_SEQUENCE_STEPS_MAX;
  const hasBeenActivated = sequence.firstActivatedAt !== null;
  const statsByStep = new Map(sequence.engagement.steps.map((item) => [item.stepId, item]));

  async function add(afterStepId: string | null) {
    if (pendingAfter !== null) return;
    setPendingAfter(afterStepId ?? "start");
    const result = await addSequenceStepAction({ sequenceId: sequence.id, afterStepId, delayDays: 2 });
    if (!result.success) {
      setPendingAfter(null);
      toast.error(describeSequenceError(result));
      router.refresh();
      return;
    }
    router.push(`/emails/sequences/${sequence.id}/e-mails/${result.data.id}`);
  }

  return (
    <ol aria-label="Parcours de la Séquence" className="max-w-2xl">
      <li>
        <TriggerCard
          sequenceId={sequence.id}
          trigger={sequence.trigger}
          sendHour={sequence.sendHour}
          tags={tags}
          quizzes={quizzes}
          isEditable={canEdit}
        />
      </li>
      {sequence.steps.map((step, index) => {
        const isLast = index === sequence.steps.length - 1;
        return (
          <li key={step.id}>
            <Connector />
            <WaitPill delayDays={step.delayDays} sendHour={sequence.sendHour} isFirst={index === 0} />
            <Connector />
            <StepCard
              sequenceId={sequence.id}
              step={step}
              index={index}
              count={sequence.steps.length}
              stats={statsByStep.get(step.id)}
              issues={sequence.activation.blocking.filter((issue) => issue.stepId === step.id)}
              hasBeenActivated={hasBeenActivated}
              canWrite={canWrite}
              isEditable={sequence.isEditable}
              isReorderLocked={sequence.isReorderLocked}
              senderComplete={senderComplete}
            />
            {canEdit && !isFull && !isLast ? (
              <div className="ml-6 flex items-center">
                <span aria-hidden className="block h-8 w-px bg-border" />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="ml-2 cursor-pointer text-muted-foreground max-md:h-11"
                  disabled={pendingAfter !== null}
                  onClick={() => void add(step.id)}
                  aria-label={`Ajouter un e-mail après l'e-mail ${index + 1}`}
                >
                  {pendingAfter === step.id ? <Spinner aria-label="Ajout en cours" /> : <Plus />}
                  Insérer un e-mail ici
                </Button>
              </div>
            ) : null}
          </li>
        );
      })}
      {canEdit ? (
        <li>
          <Connector />
          {isFull ? (
            <p className="text-muted-foreground text-sm">
              Une Séquence contient au plus {EMAIL_SEQUENCE_STEPS_MAX} e-mails.
            </p>
          ) : (
            <Button
              id={SEQUENCE_ANCHORS.addEmail}
              type="button"
              variant="outline"
              className={cn("cursor-pointer border-dashed", "max-md:h-11")}
              disabled={pendingAfter !== null}
              onClick={() => void add(sequence.steps.at(-1)?.id ?? null)}
            >
              {pendingAfter !== null && pendingAfter === (sequence.steps.at(-1)?.id ?? "start") ? (
                <Spinner aria-label="Ajout en cours" />
              ) : (
                <Plus />
              )}
              Ajouter un e-mail
            </Button>
          )}
        </li>
      ) : sequence.steps.length === 0 ? (
        <li>
          <Connector />
          <p className="rounded-lg border border-dashed p-4 text-muted-foreground text-sm">
            Aucun e-mail pour le moment.
          </p>
        </li>
      ) : null}
    </ol>
  );
}
