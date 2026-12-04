"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { ArrowLeft, CircleAlert, Clock, Eye, Lock, UserRound } from "lucide-react";

import { StepPreviewDialog } from "@/app/(dashboard)/emails/sequences/[id]/_components/step-preview-dialog";
import { SaveIndicator } from "@/app/(dashboard)/lead-magnets/quiz/[id]/_components/save-indicator";
import {
  type SaveOutcome,
  useQuizAutosave,
} from "@/app/(dashboard)/lead-magnets/quiz/[id]/_components/use-quiz-autosave";
import { BlockEditor } from "@/components/emails/block-editor";
import { EmailPreview } from "@/components/emails/email-preview";
import { SequenceStatusBadge } from "@/components/emails/sequence-status-badge";
import { SimulatedBanner } from "@/components/emails/simulated-banner";
import { TestEmailButton } from "@/components/emails/test-email-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { EMAIL_SEQUENCE_DELAY_DAYS_MAX, type EmailSequencePauseReason, type EmailSequenceStatus } from "@/db/constants";
import { sanitizeEmailContent } from "@/lib/email-blocks";
import { describeDelay, type SequenceIssue, stepIssues } from "@/lib/email-sequence-rules";
import { CAMPAIGN_FIELD_IDS, describeSequenceError } from "@/lib/email-ui";
import { FIRST_NAME_FALLBACK_MAX_LENGTH, FIRST_NAME_TOKEN } from "@/lib/email-variables";
import { updateSequenceStepAction } from "@/server/actions/email-sequences";
import {
  type EmailBlock,
  type EmailContent,
  emailContentSchema,
  emailPreviewTextSchema,
  emailSubjectSchema,
} from "@/server/schemas/email-content";
import type { SequenceStepView } from "@/server/services/email-sequences";

/** Identifiants des champs (cibles des liens « Corriger », y compris depuis le parcours : `?champ=`). */
const FIELD_IDS = {
  delay: "step-delay",
  subject: "step-subject",
  previewText: "step-preview-text",
  content: CAMPAIGN_FIELD_IDS.blocks,
} as const;

function fieldIdOf(field: SequenceIssue["field"] | string | null): string | null {
  switch (field) {
    case "subject":
      return FIELD_IDS.subject;
    case "previewText":
      return FIELD_IDS.previewText;
    case "content":
    case "links":
      return FIELD_IDS.content;
    case "delay":
      return FIELD_IDS.delay;
    default:
      return null;
  }
}

type SequenceStepEditorProps = {
  sequence: {
    id: string;
    name: string;
    status: EmailSequenceStatus;
    pausedReason: EmailSequencePauseReason | null;
    sendHour: number;
  };
  step: SequenceStepView;
  index: number;
  /** Séquence en brouillon ou en pause : contenu modifiable. */
  isEditable: boolean;
  canWrite: boolean;
  senderComplete: boolean;
  isSimulated: boolean;
  hasLogo: boolean;
  /** Champ à atteindre à l'ouverture (lien « Corriger » du parcours). */
  initialField: string | null;
};

/**
 * Éditeur d'un e-mail de Séquence : même éditeur de blocs, même aperçu et même e-mail de test que les Campagnes ;
 * enregistrement automatique en brouillon et en pause, lecture seule si la Séquence est active. Les problèmes listés
 * sont ceux de l'activation pour cet e-mail (mêmes règles que le serveur).
 */
export function SequenceStepEditor({
  sequence,
  step,
  index,
  isEditable,
  canWrite,
  senderComplete,
  isSimulated,
  hasLogo,
  initialField,
}: SequenceStepEditorProps) {
  const router = useRouter();
  const [subject, setSubject] = useState(step.subject);
  const [previewText, setPreviewText] = useState(step.previewText ?? "");
  const [content, setContent] = useState<EmailContent>(step.content);
  const [delayText, setDelayText] = useState(String(step.delayDays));
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const subjectRef = useRef<HTMLInputElement>(null);
  const isReadOnly = !canWrite || !isEditable;
  const position = index + 1;
  const sequenceHref = `/emails/sequences/${sequence.id}`;

  const delayNumber = Number(delayText);
  const isDelayValid =
    delayText.trim() !== "" &&
    Number.isInteger(delayNumber) &&
    delayNumber >= 0 &&
    delayNumber <= EMAIL_SEQUENCE_DELAY_DAYS_MAX;

  /* Enregistrement automatique ----------------------------------------------------------------------------------- */

  const save = useCallback(async (): Promise<SaveOutcome> => {
    const problems: string[] = [];
    const payload: Record<string, unknown> = { sequenceId: sequence.id, stepId: step.id };

    const subjectCheck = emailSubjectSchema.safeParse(subject);
    if (subjectCheck.success) payload.subject = subject;
    else problems.push(subjectCheck.error.issues[0]?.message.toLowerCase() ?? "objet invalide");
    const previewCheck = emailPreviewTextSchema.safeParse(previewText);
    if (previewCheck.success) payload.previewText = previewText.trim() ? previewText : null;
    else problems.push(previewCheck.error.issues[0]?.message.toLowerCase() ?? "texte d'aperçu invalide");
    const clean = sanitizeEmailContent(content);
    if (emailContentSchema.safeParse(clean).success) payload.content = clean;
    else problems.push("le contenu n'est pas enregistré tant qu'un lien ou un bloc est invalide");
    if (isDelayValid) payload.delayDays = delayNumber;
    else problems.push(`l'attente doit être un nombre entier de jours, de 0 à ${EMAIL_SEQUENCE_DELAY_DAYS_MAX}`);

    const result = await updateSequenceStepAction(payload);
    if (!result.success) {
      if (result.details?.reason === "sequence_active" || result.code === "NOT_FOUND") router.refresh();
      return {
        ok: false,
        message: describeSequenceError(result, "Cet e-mail n'existe plus : rechargez la page.").toLowerCase(),
      };
    }
    if (problems.length > 0) return { ok: false, message: problems.join(" ; ") };
    return { ok: true, savedAt: new Date() };
  }, [sequence.id, step.id, subject, previewText, content, isDelayValid, delayNumber, router]);

  const autosave = useQuizAutosave(save, !isReadOnly);
  const { schedule, flush } = autosave;

  const change = useCallback(
    <T,>(setter: (value: T) => void) =>
      (value: T) => {
        if (isReadOnly) return;
        setter(value);
        schedule();
      },
    [isReadOnly, schedule],
  );

  const setBlocks = (blocks: EmailBlock[]) => change(setContent)({ ...content, blocks });

  /* Contrôles ---------------------------------------------------------------------------------------------------- */

  const issues = stepIssues(
    { id: step.id, subject, previewText: previewText.trim() ? previewText : null, content },
    index,
  );

  function focusField(fieldId: string | null) {
    if (!fieldId) return;
    const target = document.getElementById(fieldId);
    if (!target) return;
    target.scrollIntoView({ block: "center" });
    target.focus();
  }

  // Lien « Corriger » du parcours : on atteint le champ une fois la page affichée
  // biome-ignore lint/correctness/useExhaustiveDependencies: une seule fois, à l'ouverture
  useEffect(() => {
    focusField(fieldIdOf(initialField));
  }, []);

  function insertFirstNameInSubject() {
    const input = subjectRef.current;
    const at = input?.selectionStart ?? subject.length;
    const end = input?.selectionEnd ?? at;
    change(setSubject)(`${subject.slice(0, at)}${FIRST_NAME_TOKEN}${subject.slice(end)}`);
    requestAnimationFrame(() => {
      input?.focus();
      const caret = at + FIRST_NAME_TOKEN.length;
      input?.setSelectionRange(caret, caret);
    });
  }

  const delayDescription = !isDelayValid
    ? null
    : delayNumber === 0
      ? index === 0
        ? "Part dès l'inscription du contact."
        : "Part juste après l'e-mail précédent."
      : `${describeDelay(delayNumber, sequence.sendHour)} (heure de Paris), ${index === 0 ? "après l'inscription" : "après l'e-mail précédent"}.`;

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Link
          href={sequenceHref}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground sm:min-h-0"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
          <span className="min-w-0 truncate">{sequence.name}</span>
        </Link>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <p className="text-muted-foreground text-xs">Séquence « {sequence.name} »</p>
            <h1 className="font-semibold text-3xl leading-9">E-mail {position}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <SequenceStatusBadge status={sequence.status} pausedReason={sequence.pausedReason} />
              {isReadOnly ? null : <SaveIndicator state={autosave.state} onRetry={autosave.retry} />}
            </div>
          </div>
          <div className="flex flex-wrap items-start gap-2">
            {canWrite ? null : (
              <Button type="button" variant="outline" className="cursor-pointer" onClick={() => setIsPreviewOpen(true)}>
                <Eye />
                Aperçu
              </Button>
            )}
            {canWrite ? (
              <TestEmailButton
                target={{ sequenceId: sequence.id, stepId: step.id }}
                flush={flush}
                isDisabled={!senderComplete}
              />
            ) : null}
            <Button asChild className="cursor-pointer">
              <Link href={sequenceHref}>Retour au parcours</Link>
            </Button>
          </div>
        </header>
      </div>

      {!canWrite ? (
        <p className="flex items-center gap-2 rounded-md bg-muted px-4 py-3 text-sm">
          <Lock className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          Vous consultez cet e-mail en lecture seule.
        </p>
      ) : !isEditable ? (
        <p className="flex items-start gap-2 rounded-md bg-muted px-4 py-3 text-sm">
          <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          <span>
            Séquence active : mettez-la en pause pour la modifier.{" "}
            <Link href={sequenceHref} className="cursor-pointer underline underline-offset-4">
              Retour au parcours
            </Link>
          </span>
        </p>
      ) : null}
      {isSimulated ? <SimulatedBanner /> : null}
      {!senderComplete && canWrite ? (
        <p role="status" className="flex items-start gap-2 rounded-md bg-warning-subtle px-4 py-3 text-sm text-warning">
          <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
          <span>
            L'Expéditeur est incomplet : aucun e-mail, même de test, ne peut partir.{" "}
            <Link href="/parametres/expediteur" className="cursor-pointer underline underline-offset-4">
              Compléter Paramètres &gt; Expéditeur
            </Link>
          </span>
        </p>
      ) : null}

      {canWrite && issues.length > 0 ? (
        <section
          aria-labelledby="step-issues-title"
          className="space-y-1 rounded-md border border-warning/40 bg-warning-subtle px-4 py-3"
        >
          <h2 id="step-issues-title" className="font-medium text-sm text-warning">
            À corriger avant l'activation
          </h2>
          <ul className="divide-y divide-warning/20 text-sm">
            {issues.map((issue, issueIndex) => {
              const fieldId = isReadOnly ? null : fieldIdOf(issue.field);
              return (
                <li key={`${issue.field}-${issueIndex}`} className="flex items-start gap-3 py-2">
                  <span className="min-w-0 flex-1">{issue.message.replace(/^E-mail \d+ : /, "")}</span>
                  {fieldId ? (
                    <button
                      type="button"
                      className="inline-flex min-h-11 shrink-0 cursor-pointer items-center rounded-sm text-primary underline-offset-4 outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring sm:min-h-0"
                      onClick={() => focusField(fieldId)}
                    >
                      Corriger
                    </button>
                  ) : null}
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_26rem]">
        <div className="min-w-0 space-y-8">
          <section aria-label="Informations" className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor={FIELD_IDS.delay}>Attente avant cet e-mail (jours)</Label>
              <div className="flex flex-wrap items-center gap-3">
                <Input
                  id={FIELD_IDS.delay}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={EMAIL_SEQUENCE_DELAY_DAYS_MAX}
                  step={1}
                  value={delayText}
                  disabled={isReadOnly}
                  className="w-28"
                  aria-invalid={isDelayValid ? undefined : true}
                  aria-describedby="step-delay-help"
                  onChange={(event) => change(setDelayText)(event.target.value)}
                />
                <p id="step-delay-help" className="flex items-center gap-1.5 text-muted-foreground text-sm">
                  <Clock className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
                  {delayDescription ?? `Un nombre entier de jours, de 0 à ${EMAIL_SEQUENCE_DELAY_DAYS_MAX}.`}
                </p>
              </div>
              <p className="text-muted-foreground text-xs">
                0 = immédiatement. L'heure d'envoi ({sequence.sendHour} h) se règle sur le déclencheur, dans le
                parcours.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={FIELD_IDS.subject}>Objet de l'e-mail</Label>
              <div className="flex flex-wrap gap-2">
                <Input
                  id={FIELD_IDS.subject}
                  ref={subjectRef}
                  value={subject}
                  maxLength={200}
                  disabled={isReadOnly}
                  className="min-w-0 flex-1 basis-60"
                  placeholder="Ce que vos contacts liront en premier"
                  onChange={(event) => change(setSubject)(event.target.value)}
                />
                {isReadOnly ? null : (
                  <Button
                    type="button"
                    variant="outline"
                    className="cursor-pointer max-md:h-11"
                    onClick={insertFirstNameInSubject}
                  >
                    <UserRound />
                    Insérer le prénom
                  </Button>
                )}
              </div>
              <p className="text-muted-foreground text-xs tabular-nums">{subject.length} / 200 caractères</p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor={FIELD_IDS.previewText}>Texte d'aperçu (facultatif)</Label>
              <Input
                id={FIELD_IDS.previewText}
                value={previewText}
                maxLength={150}
                disabled={isReadOnly}
                placeholder="La ligne grise qui suit l'objet dans la boîte de réception"
                onChange={(event) => change(setPreviewText)(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="step-first-name-fallback">Valeur de remplacement du prénom</Label>
              <Input
                id="step-first-name-fallback"
                value={content.firstNameFallback}
                maxLength={FIRST_NAME_FALLBACK_MAX_LENGTH}
                disabled={isReadOnly}
                className="sm:w-72"
                placeholder="Ex. chère lectrice"
                onChange={(event) => change(setContent)({ ...content, firstNameFallback: event.target.value })}
              />
              <p className="text-muted-foreground text-xs">
                Utilisée quand le prénom d'un contact est vide. Laissez vide pour écrire simplement « Bonjour, ».
              </p>
            </div>
          </section>

          <section aria-label="Contenu de l'e-mail" className="space-y-3">
            <h2 className="font-semibold text-base">Contenu</h2>
            <BlockEditor blocks={content.blocks} onChange={setBlocks} isReadOnly={isReadOnly} hasLogo={hasLogo} />
          </section>
        </div>

        <aside aria-label="Aperçu de l'e-mail" className="min-w-0 xl:sticky xl:top-6 xl:self-start">
          {canWrite ? <EmailPreview subject={subject} previewText={previewText} content={content} isAvailable /> : null}
        </aside>
      </div>

      {canWrite ? null : (
        <StepPreviewDialog
          sequenceId={sequence.id}
          stepId={step.id}
          position={position}
          open={isPreviewOpen}
          onOpenChange={setIsPreviewOpen}
        />
      )}
    </div>
  );
}
