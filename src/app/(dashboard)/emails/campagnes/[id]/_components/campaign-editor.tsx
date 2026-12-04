"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";

import { ArrowLeft, BookmarkPlus, CircleAlert, Lock, UserRound } from "lucide-react";

import { SaveIndicator } from "@/app/(dashboard)/lead-magnets/quiz/[id]/_components/save-indicator";
import {
  type SaveOutcome,
  useQuizAutosave,
} from "@/app/(dashboard)/lead-magnets/quiz/[id]/_components/use-quiz-autosave";
import { BuilderFooter } from "@/components/builder/builder-footer";
import { BuilderStepNav } from "@/components/builder/builder-step-nav";
import { BlockEditor } from "@/components/emails/block-editor";
import { CampaignStatusBadge } from "@/components/emails/campaign-status-badge";
import { EmailPreview } from "@/components/emails/email-preview";
import { SimulatedBanner } from "@/components/emails/simulated-banner";
import { TestEmailButton } from "@/components/emails/test-email-button";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { sanitizeEmailContent } from "@/lib/email-blocks";
import {
  CAMPAIGN_FIELD_IDS,
  type DraftIssue,
  describeEmailError,
  draftIssues,
  EDITOR_STEPS,
  type EditorStep as Step,
} from "@/lib/email-ui";
import { FIRST_NAME_FALLBACK_MAX_LENGTH, FIRST_NAME_TOKEN } from "@/lib/email-variables";
import { updateCampaignAction } from "@/server/actions/email-campaigns";
import { campaignNameSchema } from "@/server/schemas/email-campaigns";
import {
  type EmailBlock,
  type EmailContent,
  emailContentSchema,
  emailPreviewTextSchema,
  emailSubjectSchema,
} from "@/server/schemas/email-content";
import type { TagOption } from "@/server/services/contact-types";
import type { SelectionContact } from "@/server/services/email-campaign-selection";
import type { CampaignDetail } from "@/server/services/email-campaigns";
import type { EmailSettingsView } from "@/server/services/email-settings";

import { SaveAsTemplateDialog } from "../../_components/save-as-template-dialog";
import { RecipientsStep, type TargetSnapshot } from "./recipients-step";
import { SendStep } from "./send-step";

const STEPS = EDITOR_STEPS;

type CampaignEditorProps = {
  campaign: CampaignDetail;
  settings: EmailSettingsView;
  segments: Array<{ id: string; name: string }>;
  tags: TagOption[];
  selection: SelectionContact[];
  hasLogo: boolean;
  initialStep: Step;
  /** Droit `write` : édition, aperçu, test. */
  canWrite: boolean;
  /** Droit `send` : lancement (admin). */
  canSend: boolean;
};

function initialHasTarget(campaign: CampaignDetail): boolean {
  switch (campaign.targetMode) {
    case "segment":
      return campaign.targetSegmentId !== null && campaign.targetIssue === null;
    case "tags":
      return campaign.targetTagIds.length > 0;
    case "selection":
      return campaign.selectionCount > 0;
    case "all":
      return true;
    default:
      return false;
  }
}

/** Éditeur d'une Campagne en brouillon : Contenu, Destinataires, Envoi ; enregistrement automatique « dernier écrit gagne ». */
export function CampaignEditor({
  campaign,
  settings,
  segments,
  tags,
  selection,
  hasLogo,
  initialStep,
  canWrite,
  canSend,
}: CampaignEditorProps) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(initialStep);
  const [name, setName] = useState(campaign.name);
  const [subject, setSubject] = useState(campaign.subject);
  const [previewText, setPreviewText] = useState(campaign.previewText ?? "");
  const [content, setContent] = useState<EmailContent>(campaign.content);
  const [targetSnapshot, setTargetSnapshot] = useState<TargetSnapshot>(() => ({
    hasTarget: initialHasTarget(campaign),
    target: { mode: campaign.targetMode, segmentId: campaign.targetSegmentId, tagIds: campaign.targetTagIds },
    selection,
    selectionCount: campaign.selectionCount,
  }));
  const hasTarget = targetSnapshot.hasTarget;
  const [pendingFocusId, setPendingFocusId] = useState<string | null>(null);
  const [isSaveTemplateOpen, setIsSaveTemplateOpen] = useState(false);
  const subjectRef = useRef<HTMLInputElement>(null);
  const isReadOnly = !canWrite;

  /* Enregistrement automatique ----------------------------------------------------------------------------------- */

  const save = useCallback(async (): Promise<SaveOutcome> => {
    const problems: string[] = [];
    const payload: Record<string, unknown> = { campaignId: campaign.id };

    if (campaignNameSchema.safeParse(name).success) payload.name = name;
    else problems.push("le nom est obligatoire");
    const subjectCheck = emailSubjectSchema.safeParse(subject);
    if (subjectCheck.success) payload.subject = subject;
    else problems.push(subjectCheck.error.issues[0]?.message.toLowerCase() ?? "objet invalide");
    const previewCheck = emailPreviewTextSchema.safeParse(previewText);
    if (previewCheck.success) payload.previewText = previewText.trim() ? previewText : null;
    else problems.push(previewCheck.error.issues[0]?.message.toLowerCase() ?? "texte d'aperçu invalide");
    const clean = sanitizeEmailContent(content);
    if (emailContentSchema.safeParse(clean).success) payload.content = clean;
    else problems.push("le contenu n'est pas enregistré tant qu'un lien ou un bloc est invalide");

    const result = await updateCampaignAction(payload);
    if (!result.success) {
      if (result.details?.reason === "not_draft") router.refresh();
      return { ok: false, message: describeEmailError(result).toLowerCase() };
    }
    if (problems.length > 0) return { ok: false, message: problems.join(" ; ") };
    return { ok: true, savedAt: new Date() };
  }, [campaign.id, name, subject, previewText, content, router]);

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

  const issues = draftIssues({ name, subject, previewText, content, hasTarget, senderComplete: settings.isComplete });
  const issueCountByStep = (key: Step) => issues.filter((issue) => issue.step === key).length;

  function goToStep(next: Step) {
    setStep(next);
    window.scrollTo({ top: 0 });
  }

  function goToIssue(issue: DraftIssue) {
    setStep(issue.step);
    setPendingFocusId(issue.fieldId);
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: `step` relance la recherche du champ une fois l'étape affichée
  useEffect(() => {
    if (!pendingFocusId) return;
    const target = document.getElementById(pendingFocusId);
    if (!target) return;
    target.scrollIntoView({ block: "center" });
    target.focus();
    setPendingFocusId(null);
  }, [pendingFocusId, step]);

  function insertFirstNameInSubject() {
    const input = subjectRef.current;
    const position = input?.selectionStart ?? subject.length;
    const end = input?.selectionEnd ?? position;
    const next = `${subject.slice(0, position)}${FIRST_NAME_TOKEN}${subject.slice(end)}`;
    change(setSubject)(next);
    requestAnimationFrame(() => {
      input?.focus();
      const caret = position + FIRST_NAME_TOKEN.length;
      input?.setSelectionRange(caret, caret);
    });
  }

  const index = STEPS.findIndex((item) => item.key === step);
  const previous = STEPS[index - 1];
  const next = STEPS[index + 1];

  return (
    <div className="space-y-6">
      <div className="space-y-4">
        <Link
          href="/emails/campagnes"
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 text-muted-foreground text-sm hover:text-foreground sm:min-h-0"
        >
          <ArrowLeft className="size-4" strokeWidth={1.75} />
          Campagnes
        </Link>
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0 space-y-1.5">
            <p className="text-muted-foreground text-xs">Campagne</p>
            <h1 className="break-words font-semibold text-3xl leading-9">{name.trim() || "Campagne sans nom"}</h1>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <CampaignStatusBadge status="draft" />
              {isReadOnly ? null : <SaveIndicator state={autosave.state} onRetry={autosave.retry} />}
            </div>
          </div>
          {canWrite ? (
            <div className="flex flex-wrap items-start gap-2">
              <Button
                type="button"
                variant="outline"
                className="cursor-pointer"
                onClick={() => setIsSaveTemplateOpen(true)}
              >
                <BookmarkPlus />
                Enregistrer comme Modèle
              </Button>
              <TestEmailButton target={{ campaignId: campaign.id }} flush={flush} isDisabled={!settings.isComplete} />
              <SaveAsTemplateDialog
                campaignId={campaign.id}
                defaultName={name.trim() || campaign.name}
                open={isSaveTemplateOpen}
                onOpenChange={setIsSaveTemplateOpen}
                savePending={flush}
              />
            </div>
          ) : null}
        </header>
      </div>

      {isReadOnly ? (
        <p className="flex items-center gap-2 rounded-md bg-muted px-4 py-3 text-sm">
          <Lock className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          Vous consultez cette campagne en lecture seule.
        </p>
      ) : null}
      {settings.transport.isSimulated ? <SimulatedBanner /> : null}
      {!settings.isComplete && canWrite ? (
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

      <BuilderStepNav
        label="Étapes de la campagne"
        steps={STEPS.map((item) => ({
          key: item.key,
          label: item.label,
          isActive: item.key === step,
          onSelect: () => goToStep(item.key),
          issueCount: issueCountByStep(item.key),
        }))}
      />

      {step === "contenu" ? (
        <div className="grid gap-10 xl:grid-cols-[minmax(0,1fr)_26rem]">
          <div className="min-w-0 space-y-8">
            <section aria-label="Informations" className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor={CAMPAIGN_FIELD_IDS.name}>Nom de la campagne</Label>
                <Input
                  id={CAMPAIGN_FIELD_IDS.name}
                  value={name}
                  maxLength={150}
                  disabled={isReadOnly}
                  onChange={(event) => change(setName)(event.target.value)}
                />
                <p className="text-muted-foreground text-xs">
                  Visible de vous seulement, pour la retrouver dans la liste.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor={CAMPAIGN_FIELD_IDS.subject}>Objet de l'e-mail</Label>
                <div className="flex flex-wrap gap-2">
                  <Input
                    id={CAMPAIGN_FIELD_IDS.subject}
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
                <Label htmlFor={CAMPAIGN_FIELD_IDS.previewText}>Texte d'aperçu (facultatif)</Label>
                <Input
                  id={CAMPAIGN_FIELD_IDS.previewText}
                  value={previewText}
                  maxLength={150}
                  disabled={isReadOnly}
                  placeholder="La ligne grise qui suit l'objet dans la boîte de réception"
                  onChange={(event) => change(setPreviewText)(event.target.value)}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="campaign-first-name-fallback">Valeur de remplacement du prénom</Label>
                <Input
                  id="campaign-first-name-fallback"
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
            <EmailPreview subject={subject} previewText={previewText} content={content} isAvailable={canWrite} />
          </aside>
        </div>
      ) : null}

      {step === "destinataires" ? (
        <div className="max-w-3xl space-y-4">
          {campaign.targetIssue === "segment_missing" ? (
            <p role="alert" className="flex items-start gap-2 text-destructive text-sm">
              <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
              Le Segment choisi a été supprimé : choisissez un autre ciblage.
            </p>
          ) : null}
          <RecipientsStep
            campaignId={campaign.id}
            isReadOnly={isReadOnly}
            segments={segments}
            tags={tags}
            initialTarget={targetSnapshot.target}
            initialSelection={targetSnapshot.selection}
            initialSelectionCount={targetSnapshot.selectionCount}
            onTargetChange={setTargetSnapshot}
          />
        </div>
      ) : null}

      {step === "envoi" ? (
        <div className="max-w-3xl">
          <SendStep
            campaignId={campaign.id}
            name={name}
            subject={subject}
            settings={settings}
            issues={issues}
            target={targetSnapshot.target}
            selectionCount={targetSnapshot.selectionCount}
            canSend={canSend}
            isReadOnly={isReadOnly}
            flush={flush}
            onGoToIssue={goToIssue}
          />
        </div>
      ) : null}

      <BuilderFooter
        previous={previous ? { label: previous.label, onClick: () => goToStep(previous.key) } : undefined}
        next={next ? { label: next.label, onClick: () => goToStep(next.key) } : undefined}
      />
    </div>
  );
}
