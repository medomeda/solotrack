"use client";

import { useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { CircleAlert, Zap } from "lucide-react";
import { toast } from "sonner";

import { ColorDot } from "@/components/color-dot";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import {
  EMAIL_SEQUENCE_SEND_HOUR_MAX,
  EMAIL_SEQUENCE_SEND_HOUR_MIN,
  type EmailSequenceTriggerType,
} from "@/db/constants";
import { SEQUENCE_TRIGGER_LABELS } from "@/lib/email-labels";
import { describeSequenceError } from "@/lib/email-ui";
import { updateSequenceSettingsAction } from "@/server/actions/email-sequences";
import type { TagOption } from "@/server/services/contact-types";
import type { SequenceTriggerView } from "@/server/services/email-sequences";

import { SEQUENCE_ANCHORS } from "./issue-target";

export type QuizChoice = { id: string; title: string; isPublished: boolean };

const HOURS = Array.from(
  { length: EMAIL_SEQUENCE_SEND_HOUR_MAX - EMAIL_SEQUENCE_SEND_HOUR_MIN + 1 },
  (_, index) => EMAIL_SEQUENCE_SEND_HOUR_MIN + index,
);
const TRIGGER_TYPES: EmailSequenceTriggerType[] = ["tag_added", "quiz_completed"];

/**
 * Carte « Déclencheur » en tête du parcours : l'événement qui inscrit un contact (Étiquette ajoutée ou quiz terminé,
 * choisi parmi ceux du workspace) et l'heure d'envoi des e-mails après une attente (heure de Paris). Modifiable en
 * brouillon ou en pause seulement ; chaque choix est enregistré aussitôt.
 */
export function TriggerCard({
  sequenceId,
  trigger,
  sendHour,
  tags,
  quizzes,
  isEditable,
}: {
  sequenceId: string;
  trigger: SequenceTriggerView | null;
  sendHour: number;
  tags: readonly TagOption[];
  quizzes: readonly QuizChoice[];
  isEditable: boolean;
}) {
  const router = useRouter();
  const [type, setType] = useState<EmailSequenceTriggerType | null>(trigger?.type ?? null);
  const [pendingField, setPendingField] = useState<"trigger" | "hour" | null>(null);
  const refValue = trigger && trigger.type === type && !trigger.isMissing ? trigger.refId : "";

  async function save(field: "trigger" | "hour", payload: Record<string, unknown>) {
    setPendingField(field);
    const result = await updateSequenceSettingsAction({ sequenceId, ...payload });
    setPendingField(null);
    if (!result.success) {
      toast.error(
        describeSequenceError(
          result,
          field === "trigger"
            ? "Cette Étiquette ou ce quiz n'existe plus : rechargez la page."
            : "Cette Séquence n'existe plus : rechargez la page.",
        ),
      );
      router.refresh();
      return;
    }
    toast.success(field === "trigger" ? "Déclencheur enregistré" : "Heure d'envoi enregistrée");
    router.refresh();
  }

  const missingLabel =
    trigger?.isMissing && trigger.type === type
      ? trigger.type === "tag_added"
        ? "L'Étiquette choisie a été supprimée : choisissez-en une autre."
        : "Le quiz choisi a été supprimé : choisissez-en un autre."
      : null;

  return (
    <section
      id={SEQUENCE_ANCHORS.trigger}
      tabIndex={-1}
      aria-labelledby="sequence-trigger-title"
      className="space-y-4 rounded-lg border border-primary bg-accent p-4 outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      <div className="flex items-start gap-3">
        <Zap className="mt-0.5 size-4 shrink-0 text-primary" strokeWidth={1.75} aria-hidden />
        <div className="min-w-0 flex-1">
          <p id="sequence-trigger-title" className="text-muted-foreground text-xs">
            Déclencheur
          </p>
          <p className="font-medium text-sm">{trigger ? trigger.label : "Aucun déclencheur choisi"}</p>
          <p className="text-muted-foreground text-xs">Envois à {sendHour} h, heure de Paris</p>
        </div>
        {pendingField ? <Spinner aria-label="Enregistrement en cours" /> : null}
      </div>

      {isEditable ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sequence-trigger-type">Quand</Label>
            <Select
              value={type ?? ""}
              onValueChange={(value) => setType(value as EmailSequenceTriggerType)}
              disabled={pendingField !== null}
            >
              <SelectTrigger id="sequence-trigger-type" className="w-full cursor-pointer bg-background max-md:h-11">
                <SelectValue placeholder="Choisir un événement" />
              </SelectTrigger>
              <SelectContent>
                {TRIGGER_TYPES.map((value) => (
                  <SelectItem key={value} value={value} className="cursor-pointer">
                    {SEQUENCE_TRIGGER_LABELS[value]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {type === "tag_added" ? (
            <div className="space-y-1.5">
              <Label htmlFor="sequence-trigger-tag">Étiquette</Label>
              {tags.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Aucune Étiquette.{" "}
                  <Link
                    href="/parametres/etiquettes"
                    className="cursor-pointer text-primary underline underline-offset-4"
                  >
                    Créez-en une
                  </Link>{" "}
                  d'abord.
                </p>
              ) : (
                <Select
                  value={refValue}
                  onValueChange={(tagId) => void save("trigger", { trigger: { type: "tag_added", tagId } })}
                  disabled={pendingField !== null}
                >
                  <SelectTrigger
                    id="sequence-trigger-tag"
                    className="w-full cursor-pointer bg-background max-md:h-11"
                    aria-invalid={missingLabel ? true : undefined}
                  >
                    <SelectValue placeholder="Choisir une Étiquette" />
                  </SelectTrigger>
                  <SelectContent>
                    {tags.map((tag) => (
                      <SelectItem key={tag.id} value={tag.id} className="cursor-pointer">
                        <ColorDot color={tag.color} />
                        {tag.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          ) : null}

          {type === "quiz_completed" ? (
            <div className="space-y-1.5">
              <Label htmlFor="sequence-trigger-quiz">Quiz</Label>
              {quizzes.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  Aucun quiz.{" "}
                  <Link href="/lead-magnets" className="cursor-pointer text-primary underline underline-offset-4">
                    Créez-en un
                  </Link>{" "}
                  d'abord.
                </p>
              ) : (
                <Select
                  value={refValue}
                  onValueChange={(quizId) => void save("trigger", { trigger: { type: "quiz_completed", quizId } })}
                  disabled={pendingField !== null}
                >
                  <SelectTrigger
                    id="sequence-trigger-quiz"
                    className="w-full cursor-pointer bg-background max-md:h-11"
                    aria-invalid={missingLabel ? true : undefined}
                  >
                    <SelectValue placeholder="Choisir un quiz" />
                  </SelectTrigger>
                  <SelectContent>
                    {quizzes.map((quiz) => (
                      <SelectItem key={quiz.id} value={quiz.id} className="cursor-pointer">
                        {quiz.title}
                        {quiz.isPublished ? null : <span className="text-muted-foreground"> (non publié)</span>}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
          ) : null}

          {missingLabel ? (
            <p role="alert" className="flex items-start gap-2 text-sm text-warning sm:col-span-2">
              <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
              {missingLabel}
            </p>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="sequence-send-hour">Heure d'envoi</Label>
            <Select
              value={String(sendHour)}
              onValueChange={(value) => void save("hour", { sendHour: Number(value) })}
              disabled={pendingField !== null}
            >
              <SelectTrigger id="sequence-send-hour" className="w-full cursor-pointer bg-background max-md:h-11">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {HOURS.map((hour) => (
                  <SelectItem key={hour} value={String(hour)} className="cursor-pointer">
                    {hour} h
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-muted-foreground text-xs">
              Heure de Paris. Un e-mail « immédiat » part dès l'inscription, sans attendre cette heure.
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
