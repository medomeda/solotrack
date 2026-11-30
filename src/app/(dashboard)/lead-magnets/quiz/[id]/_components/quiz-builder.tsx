"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { useRouter } from "next/navigation";

import { ExternalLink, Lock, Monitor, Smartphone } from "lucide-react";
import { toast } from "sonner";

import { BuilderFooter } from "@/components/builder/builder-footer";
import type { BrandPreview } from "@/components/lead-magnets/brand-header";
import { ConfirmDialog } from "@/components/lead-magnets/confirm-dialog";
import { QuizBuilderHeader } from "@/components/lead-magnets/quiz-builder-header";
import { Button } from "@/components/ui/button";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import {
  adjacentSteps,
  countIssuesByStep,
  normalizeSlugInput,
  QUIZ_STEP_LABELS,
  sanitizeContentForSave,
  slugFollowsTitle,
} from "@/lib/quiz-builder";
import {
  isValidQuizSlug,
  type PublishIssue,
  QUIZ_BUILDER_STEPS,
  type QuizBuilderStep,
  type QuizScoreWarning,
  quizScoreWarnings,
  suggestQuizSlug,
  validateForPublish,
  withSlugSuffix,
} from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";
import {
  checkSlugAction,
  publishQuizAction,
  restoreQuizAction,
  unpublishQuizAction,
  updateQuizDraftAction,
} from "@/server/actions/quizzes";
import type { QuizContent } from "@/server/schemas/quiz-content";
import { quizSlugSchema } from "@/server/schemas/quizzes";
import type { TagOption } from "@/server/services/contact-types";
import type { QuizDetail, QuizDisplayStatus } from "@/server/services/quizzes";

import { focusIdForIssue, focusIdForWarning } from "./builder-ui";
import { type PreviewDevice, QuizPreview } from "./quiz-preview";
import { SaveIndicator } from "./save-indicator";
import { StepCapture } from "./step-capture";
import { type SlugCheck, StepInformations } from "./step-informations";
import { StepProfils } from "./step-profils";
import { StepPublication } from "./step-publication";
import { StepQuestions } from "./step-questions";
import { StepResultats } from "./step-resultats";
import { type SaveOutcome, useQuizAutosave } from "./use-quiz-autosave";

/** Délai avant de vérifier la disponibilité d'une adresse saisie. */
const SLUG_CHECK_DELAY_MS = 400;
/** Suffixes essayés automatiquement quand l'adresse proposée depuis le titre est prise. */
const MAX_AUTO_SUFFIX = 20;

type QuizMeta = {
  status: QuizDetail["status"];
  displayStatus: QuizDisplayStatus;
  hasUnpublishedChanges: boolean;
  isSlugLocked: boolean;
  latestVersionNumber: number | null;
};

export function QuizBuilder({
  quiz,
  tags: initialTags,
  brand,
  origin,
  initialStep,
  canWrite,
  canAdmin,
}: {
  quiz: QuizDetail;
  tags: TagOption[];
  brand: BrandPreview;
  origin: string;
  initialStep: QuizBuilderStep;
  canWrite: boolean;
  canAdmin: boolean;
}) {
  const router = useRouter();
  const [step, setStep] = useState<QuizBuilderStep>(initialStep);
  const [title, setTitle] = useState(quiz.title);
  const [slug, setSlug] = useState(quiz.slug);
  const [content, setContent] = useState<QuizContent>(quiz.content);
  const [tags, setTags] = useState<TagOption[]>(initialTags);
  const [meta, setMeta] = useState<QuizMeta>({
    status: quiz.status,
    displayStatus: quiz.displayStatus,
    hasUnpublishedChanges: quiz.hasUnpublishedChanges,
    isSlugLocked: quiz.isSlugLocked,
    latestVersionNumber: quiz.latestVersion?.number ?? null,
  });
  const [savedSlug, setSavedSlug] = useState(quiz.slug);
  const [isSlugAuto, setIsSlugAuto] = useState(!quiz.isSlugLocked && slugFollowsTitle(quiz.slug, quiz.title));
  const [slugCheck, setSlugCheck] = useState<SlugCheck>({ kind: "idle" });
  const [selectedQuestionId, setSelectedQuestionId] = useState<string | null>(quiz.content.questions[0]?.id ?? null);
  const [selectedProfileId, setSelectedProfileId] = useState<string | null>(quiz.content.profiles[0]?.id ?? null);
  const [device, setDevice] = useState<PreviewDevice>("desktop");
  /** Élément à focaliser après un « Corriger » (il n'existe qu'une fois l'étape affichée). */
  const [pendingFocusId, setPendingFocusId] = useState<string | null>(null);
  const [isPublishing, setIsPublishing] = useState(false);
  const [lifecycle, setLifecycle] = useState<{ open: boolean; pending: boolean; error: string | null }>({
    open: false,
    pending: false,
    error: null,
  });

  const isArchived = meta.status === "archived";
  const isReadOnly = !canWrite || isArchived;

  /* Enregistrement automatique ----------------------------------------------------------------------------------- */

  const save = useCallback(async (): Promise<SaveOutcome> => {
    // L'adresse n'est envoyée que si elle a changé, qu'elle est valide et que sa disponibilité est confirmée
    const shouldSendSlug =
      !meta.isSlugLocked && slug !== savedSlug && slugCheck.kind === "available" && slugCheck.slug === slug;
    const payload = {
      quizId: quiz.id,
      title,
      content: sanitizeContentForSave(content),
      ...(shouldSendSlug ? { slug } : {}),
    };
    let result = await updateQuizDraftAction(payload);
    if (!result.success && result.code === "NAME_TAKEN" && shouldSendSlug) {
      // Adresse prise entre la vérification et l'enregistrement : on enregistre le reste sans elle
      setSlugCheck({ kind: "taken", slug });
      result = await updateQuizDraftAction({ quizId: quiz.id, title, content: payload.content });
    }
    if (!result.success) {
      return {
        ok: false,
        message: result.code === "FORBIDDEN" ? "un quiz archivé est en lecture seule" : result.error.toLowerCase(),
      };
    }
    setSavedSlug(result.data.slug);
    setMeta((current) => ({ ...current, hasUnpublishedChanges: result.data.hasUnpublishedChanges }));
    return { ok: true, savedAt: new Date(result.data.savedAt) };
  }, [quiz.id, title, slug, savedSlug, slugCheck, content, meta.isSlugLocked]);

  const autosave = useQuizAutosave(save, !isReadOnly);
  const { schedule } = autosave;

  const update = useCallback(
    (change: (current: QuizContent) => QuizContent) => {
      if (isReadOnly) return;
      setContent(change);
      schedule();
    },
    [isReadOnly, schedule],
  );

  /* Adresse publique --------------------------------------------------------------------------------------------- */

  useEffect(() => {
    if (meta.isSlugLocked || isReadOnly || slug === savedSlug) {
      setSlugCheck({ kind: "idle" });
      return;
    }
    const parsed = quizSlugSchema.safeParse(slug);
    if (!parsed.success) {
      setSlugCheck({ kind: "invalid", slug, message: parsed.error.issues[0]?.message ?? "Adresse invalide" });
      return;
    }
    let isCancelled = false;
    setSlugCheck({ kind: "checking", slug });
    const timer = setTimeout(async () => {
      const result = await checkSlugAction({ slug, quizId: quiz.id });
      if (isCancelled) return;
      if (!result.success) {
        setSlugCheck({ kind: "error", slug });
        return;
      }
      if (result.data.available) {
        setSlugCheck({ kind: "available", slug });
        schedule();
        return;
      }
      setSlugCheck({ kind: "taken", slug });
      // Proposition automatique prise : on essaie le suffixe suivant (-2, -3…)
      if (isSlugAuto) {
        const base = suggestQuizSlug(title);
        const match = slug.match(/-(\d+)$/);
        const next = slug === base ? 2 : Number(match?.[1] ?? 1) + 1;
        if (next <= MAX_AUTO_SUFFIX) setSlug(withSlugSuffix(base, next));
      }
    }, SLUG_CHECK_DELAY_MS);
    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [slug, savedSlug, meta.isSlugLocked, isReadOnly, quiz.id, isSlugAuto, title, schedule]);

  function changeTitle(value: string) {
    if (isReadOnly) return;
    setTitle(value);
    if (isSlugAuto && !meta.isSlugLocked) setSlug(suggestQuizSlug(value));
    schedule();
  }

  function changeSlug(value: string) {
    if (isReadOnly || meta.isSlugLocked) return;
    setIsSlugAuto(false);
    setSlug(normalizeSlugInput(value));
  }

  function resetSlug() {
    setIsSlugAuto(true);
    setSlug(suggestQuizSlug(title));
  }

  /* Contrôles, étapes -------------------------------------------------------------------------------------------- */

  const tagIds = useMemo(() => new Set(tags.map((tag) => tag.id)), [tags]);
  const issues = useMemo(
    () =>
      validateForPublish({
        title,
        // L'adresse n'est contrôlée que si elle est encore modifiable et invalide (sinon l'adresse enregistrée sert)
        slug: !meta.isSlugLocked && !isValidQuizSlug(slug) ? slug : undefined,
        content: sanitizeContentForSave(content),
        tagIds,
      }),
    [title, slug, content, tagIds, meta.isSlugLocked],
  );
  const issueCounts = countIssuesByStep(issues);
  // Avertissements non bloquants du mode « par plage de score » (chevauchement, plage jamais obtenue)
  const warnings = useMemo(() => quizScoreWarnings(content), [content]);

  const goToStep = useCallback((next: QuizBuilderStep) => {
    setStep(next);
    const url = new URL(window.location.href);
    url.searchParams.set("etape", next);
    window.history.replaceState(null, "", url);
    window.scrollTo({ top: 0 });
  }, []);

  function goToIssue(issue: PublishIssue) {
    if (issue.questionId) setSelectedQuestionId(issue.questionId);
    if (issue.profileId) setSelectedProfileId(issue.profileId);
    goToStep(issue.step);
    setPendingFocusId(focusIdForIssue(issue));
  }

  function goToWarning(warning: QuizScoreWarning) {
    if (warning.code === "RANGE_UNREACHABLE") setSelectedProfileId(warning.profileId);
    goToStep("resultats");
    setPendingFocusId(focusIdForWarning(warning));
  }

  useEffect(() => {
    if (!pendingFocusId) return;
    // Après le rendu de l'étape : focus et défilement jusqu'à l'élément à corriger
    const frame = requestAnimationFrame(() => {
      const element = document.getElementById(pendingFocusId);
      if (element) {
        element.scrollIntoView({ block: "center" });
        element.focus({ preventScroll: true });
      }
      setPendingFocusId(null);
    });
    return () => cancelAnimationFrame(frame);
  }, [pendingFocusId]);

  /* Publication et cycle de vie ---------------------------------------------------------------------------------- */

  async function publish() {
    if (isPublishing) return;
    setIsPublishing(true);
    // Le brouillon le plus récent doit être enregistré avant de figer une version
    const flushed = await autosave.flush();
    if (flushed && !flushed.ok) {
      setIsPublishing(false);
      toast.error("Enregistrez d'abord le brouillon (échec de l'enregistrement).");
      return;
    }
    const result = await publishQuizAction({ quizId: quiz.id });
    setIsPublishing(false);
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    if (result.data.status === "blocked") {
      toast.error(`Publication refusée : ${result.data.issues.length} problème(s) bloquant(s).`);
      return;
    }
    const { versionNumber, versionCreated } = result.data;
    setMeta((current) => ({
      ...current,
      status: "published",
      displayStatus: "published",
      hasUnpublishedChanges: false,
      isSlugLocked: true,
      latestVersionNumber: versionNumber,
    }));
    setSlugCheck({ kind: "idle" });
    toast.success(
      versionCreated
        ? `Quiz publié : version ${versionNumber} en ligne`
        : `Aucun changement : la version ${versionNumber} reste en ligne`,
    );
    router.refresh();
  }

  async function confirmUnpublish() {
    setLifecycle((current) => ({ ...current, pending: true, error: null }));
    const result = await unpublishQuizAction({ quizId: quiz.id });
    if (!result.success) {
      setLifecycle((current) => ({ ...current, pending: false, error: result.error }));
      return;
    }
    setLifecycle({ open: false, pending: false, error: null });
    setMeta((current) => ({ ...current, status: "draft", displayStatus: result.data.displayStatus }));
    toast.success("Quiz dépublié : le lien public est coupé");
  }

  async function restore() {
    const result = await restoreQuizAction({ quizId: quiz.id });
    if (!result.success) {
      toast.error(result.error);
      return;
    }
    toast.success("Quiz restauré en brouillon");
    router.refresh();
  }

  /* Rendu -------------------------------------------------------------------------------------------------------- */

  const publicUrl = `${origin}/q/${slug}`;
  const { previous, next } = adjacentSteps(step);

  return (
    <div className="space-y-8">
      <QuizBuilderHeader
        quizId={quiz.id}
        title={title}
        displayStatus={meta.displayStatus}
        hasUnpublishedChanges={meta.hasUnpublishedChanges}
        isStatsActive={false}
        aside={isReadOnly ? null : <SaveIndicator state={autosave.state} onRetry={autosave.retry} />}
        actions={
          meta.displayStatus === "published" ? (
            <Button asChild variant="outline" className="cursor-pointer">
              <a href={`${origin}/q/${savedSlug}`} target="_blank" rel="noopener noreferrer">
                <ExternalLink />
                Voir le quiz
              </a>
            </Button>
          ) : null
        }
        steps={QUIZ_BUILDER_STEPS.map((key) => ({
          key,
          label: QUIZ_STEP_LABELS[key],
          isActive: key === step,
          onSelect: () => goToStep(key),
          issueCount: key === "publication" ? undefined : issueCounts[key],
        }))}
      />

      {isReadOnly ? (
        <div role="status" className="flex flex-wrap items-center gap-3 rounded-md bg-muted px-4 py-3 text-sm">
          <Lock className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
          <span className="min-w-0 flex-1">
            {isArchived
              ? "Ce quiz est archivé : il est en lecture seule et son lien public est coupé."
              : "Lecture seule : votre rôle permet de consulter ce quiz sans le modifier."}
          </span>
          {isArchived && canAdmin ? (
            <Button type="button" variant="outline" size="sm" className="cursor-pointer" onClick={() => void restore()}>
              Restaurer en brouillon
            </Button>
          ) : null}
        </div>
      ) : null}

      <div className={cn("grid gap-10", step !== "publication" && "xl:grid-cols-[minmax(0,1fr)_26rem]")}>
        <div className="min-w-0">
          {step === "informations" ? (
            <StepInformations
              title={title}
              introduction={content.introduction}
              slug={slug}
              slugCheck={slugCheck}
              isSlugLocked={meta.isSlugLocked}
              isSlugAuto={isSlugAuto}
              origin={origin}
              isReadOnly={isReadOnly}
              onTitleChange={changeTitle}
              onIntroductionChange={(value) => update((current) => ({ ...current, introduction: value }))}
              onSlugChange={changeSlug}
              onSlugReset={resetSlug}
            />
          ) : null}
          {step === "profils" ? (
            <StepProfils
              content={content}
              update={update}
              isReadOnly={isReadOnly}
              issues={issues}
              onSelectProfile={setSelectedProfileId}
            />
          ) : null}
          {step === "questions" ? (
            <StepQuestions
              content={content}
              update={update}
              isReadOnly={isReadOnly}
              issues={issues}
              selectedQuestionId={selectedQuestionId}
              onSelectQuestion={setSelectedQuestionId}
              onGoToProfiles={() => goToStep("profils")}
            />
          ) : null}
          {step === "resultats" ? (
            <StepResultats
              content={content}
              update={update}
              isReadOnly={isReadOnly}
              issues={issues}
              tags={tags}
              onTagCreated={(tag) =>
                setTags((current) => [...current, tag].sort((a, b) => a.name.localeCompare(b.name, "fr")))
              }
              selectedProfileId={selectedProfileId}
              onSelectProfile={setSelectedProfileId}
              onGoToProfiles={() => goToStep("profils")}
              onGoToCapture={() => goToStep("capture")}
              onGoToQuestions={() => goToStep("questions")}
            />
          ) : null}
          {step === "capture" ? (
            <StepCapture content={content} update={update} isReadOnly={isReadOnly} issues={issues} />
          ) : null}
          {step === "publication" ? (
            <StepPublication
              title={title}
              slug={savedSlug}
              publicUrl={`${origin}/q/${savedSlug}`}
              displayStatus={meta.displayStatus}
              hasUnpublishedChanges={meta.hasUnpublishedChanges}
              latestVersionNumber={meta.latestVersionNumber}
              issues={issues}
              warnings={warnings}
              canPublish={!isReadOnly}
              canUnpublish={canAdmin && !isArchived}
              isPublishing={isPublishing}
              onPublish={() => void publish()}
              onUnpublish={() => setLifecycle({ open: true, pending: false, error: null })}
              onGoToIssue={goToIssue}
              onGoToWarning={goToWarning}
            />
          ) : null}
        </div>

        {step !== "publication" ? (
          <aside aria-label="Aperçu" className="min-w-0 space-y-3 xl:sticky xl:top-6 xl:self-start">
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
                    className="h-10 cursor-pointer gap-1.5 px-3 text-xs data-[state=on]:bg-card data-[state=on]:ring-1 data-[state=on]:ring-border sm:h-7 sm:px-2.5"
                  >
                    <Monitor className="size-3.5" strokeWidth={1.75} aria-hidden />
                    Ordinateur
                  </ToggleGroupItem>
                  <ToggleGroupItem
                    value="mobile"
                    aria-label="Mobile"
                    className="h-10 cursor-pointer gap-1.5 px-3 text-xs data-[state=on]:bg-card data-[state=on]:ring-1 data-[state=on]:ring-border sm:h-7 sm:px-2.5"
                  >
                    <Smartphone className="size-3.5" strokeWidth={1.75} aria-hidden />
                    Mobile
                  </ToggleGroupItem>
                </ToggleGroup>
              </div>
            </div>
            <QuizPreview
              brand={brand}
              title={title}
              content={content}
              step={step}
              selectedQuestionId={selectedQuestionId}
              selectedProfileId={selectedProfileId}
              device={device}
              publicUrl={publicUrl}
            />
          </aside>
        ) : null}
      </div>

      <BuilderFooter
        previous={previous ? { label: QUIZ_STEP_LABELS[previous], onClick: () => goToStep(previous) } : undefined}
        next={next ? { label: QUIZ_STEP_LABELS[next], onClick: () => goToStep(next) } : undefined}
      />

      <ConfirmDialog
        open={lifecycle.open}
        onOpenChange={(open) => (open ? undefined : setLifecycle({ open: false, pending: false, error: null }))}
        title="Dépublier ce quiz ?"
        description="Le lien public affichera « Ce quiz n'est pas disponible ». Les participations, les contacts et les statistiques sont conservés ; vous pourrez republier."
        confirmLabel="Dépublier"
        isPending={lifecycle.pending}
        errorMessage={lifecycle.error}
        onConfirm={() => void confirmUnpublish()}
      />
    </div>
  );
}
