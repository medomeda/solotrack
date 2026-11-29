"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

import { ArrowRight } from "lucide-react";

import { Button } from "@/components/ui/button";
import type { BrandColor } from "@/db/constants";
import { BRAND_COLOR_CLASSES as BRAND_THEMES } from "@/lib/brand-colors";
import type { PublicQuizContent } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";

import { CaptureForm } from "./capture-form";
import { CaptureNotice } from "./capture-notice";
import type { ContactPayload } from "./capture-validation";
import { GENERIC_ERROR, sendCapture, sendComplete, sendStart, sendVisit } from "./public-quiz-api";
import { QuestionStep } from "./question-step";
import { QuizProgress } from "./quiz-progress";
import {
  emptyProgress,
  hasCaptureStep,
  isValidSessionId,
  newSessionId,
  orderedAnswerIds,
  parseSavedProgress,
  progressPercent,
  remainingCaptureDelayMs,
  remainingDelayMs,
  restoreProgress,
  type SavedProgress,
  sanitizeAnswers,
  serializeProgress,
  shouldOfferCapture,
  storageKeyOf,
} from "./quiz-session";
import { ResultView } from "./result-view";
import { readTraffic } from "./traffic";

/** Contenu affiché : version publiée servie par la page, ou celle de la participation en cours (reprise). */
export type RunnerContent = PublicQuizContent & { versionId: string; title: string };

type QuizRunnerProps = { slug: string; initialContent: RunnerContent; brandColor: BrandColor };

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

function readStorage(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch {
    return null; // stockage indisponible (navigation privée stricte) : pas de reprise, le quiz reste utilisable
  }
}

function writeStorage(key: string, value: string) {
  try {
    window.sessionStorage.setItem(key, value);
  } catch {
    // sans conséquence
  }
}

/** Confirmation affichée après une capture différée, ou après « Non merci ». */
type CaptureOutcomeNotice = "captured" | "dismissed" | null;

/**
 * Parcours de la répondante : accueil → une question à la fois → puis, selon le moment de la capture (ADR 005) :
 * - avant le résultat : écran de capture → résultat (`complete` avec `contact`) ;
 * - après le résultat : résultat (`complete` sans coordonnées, `submissionId` gardé) → formulaire dessous → `capture` ;
 *   « obligatoire » : listes et appel à l'action reçus seulement à la capture ; « facultatif » : « Non merci ».
 * Progression conservée dans l'onglet (sessionStorage, aucune coordonnée) ; `visit` au chargement, `start` au clic
 * « Commencer » (et à chaque rechargement en cours de parcours). Le profil est calculé par le serveur.
 */
export function QuizRunner({ slug, initialContent, brandColor }: QuizRunnerProps) {
  const theme = BRAND_THEMES[brandColor];
  const storageKey = storageKeyOf(slug);
  const [content, setContent] = useState<RunnerContent>(initialContent);
  // Avant lecture du stockage : rendu serveur de l'accueil (identique pour tous)
  const [progress, setProgress] = useState<SavedProgress>(() => emptyProgress("", {}));
  const [isHydrated, setIsHydrated] = useState(false);
  const [questionError, setQuestionError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [startError, setStartError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureNotice, setCaptureNotice] = useState<CaptureOutcomeNotice>(null);
  const noticeRef = useRef<HTMLDivElement | null>(null);

  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const progressRef = useRef(progress);
  progressRef.current = progress;
  const contentRef = useRef(content);
  contentRef.current = content;
  const startPromise = useRef<Promise<boolean> | null>(null);
  // Nombre de changements d'écran faits par la répondante (0 au chargement : pas de déplacement du focus)
  const [navigationCount, setNavigationCount] = useState(0);

  const questions = content.questions;
  const question = questions[progress.index];
  const mode = content.capture.mode;
  const withCaptureStep = hasCaptureStep(mode);

  /** Démarrage idempotent : une seule requête en vol ; `restart` après un 409 (participation introuvable). */
  const ensureStarted = useCallback(
    (restart = false): Promise<boolean> => {
      if (startPromise.current && !restart) return startPromise.current;
      const promise = (async () => {
        const { sessionId, traffic } = progressRef.current;
        const response = await sendStart(slug, sessionId, contentRef.current.versionId, traffic);
        if (!response.ok) {
          startPromise.current = null;
          return false;
        }
        const switched = response.data.content;
        if (switched && response.data.versionId !== contentRef.current.versionId) {
          // Participation commencée sur une autre version : on continue sur SA version
          const next: RunnerContent = { ...switched, versionId: response.data.versionId };
          contentRef.current = next;
          setContent(next);
          setProgress((current) => restoreProgress(current, next.questions, next.capture.mode));
        }
        setProgress((current) => ({
          ...current,
          isStarted: true,
          startedAt: restart || current.startedAt === null ? Date.now() : current.startedAt,
        }));
        return true;
      })();
      startPromise.current = promise;
      return promise;
    },
    [slug],
  );

  // Lecture du stockage avant affichage (évite de montrer l'accueil puis la question en cours)
  useLayoutEffect(() => {
    const saved = parseSavedProgress(readStorage(storageKey));
    const restored =
      saved && isValidSessionId(saved.sessionId)
        ? restoreProgress(saved, initialContent.questions, initialContent.capture.mode)
        : emptyProgress(newSessionId(), readTraffic(window.location, document.referrer));
    progressRef.current = restored;
    setProgress(restored);
    setIsHydrated(true);
  }, [storageKey, initialContent.questions, initialContent.capture.mode]);

  // Après restauration : visite (une par session), et re-démarrage si un parcours était en cours
  useEffect(() => {
    if (!isHydrated) return;
    const current = progressRef.current;
    if (!current.isVisitSent) {
      void sendVisit(slug, current.sessionId, current.traffic).then((response) => {
        if (response.ok) setProgress((value) => ({ ...value, isVisitSent: true }));
      });
    }
    if (current.isStarted && current.step !== "result") void ensureStarted();
  }, [isHydrated, slug, ensureStarted]);

  // Sauvegarde de la progression
  useEffect(() => {
    if (isHydrated) writeStorage(storageKey, serializeProgress(progress));
  }, [isHydrated, storageKey, progress]);

  // Changement d'écran : retour en haut et focus sur le titre (lecteurs d'écran, clavier)
  useEffect(() => {
    if (navigationCount === 0) return;
    window.scrollTo({ top: 0 });
    headingRef.current?.focus({ preventScroll: true });
  }, [navigationCount]);

  // Confirmation de capture ou de « Non merci » : le formulaire disparaît, le focus va au message
  useEffect(() => {
    if (captureNotice) noticeRef.current?.focus();
  }, [captureNotice]);

  function go(patch: Partial<SavedProgress>) {
    setNavigationCount((count) => count + 1);
    setProgress((current) => ({ ...current, ...patch }));
  }

  function begin() {
    setStartError(null);
    go({ step: "question", index: 0 });
    void ensureStarted().then((isOk) => {
      if (!isOk) setStartError("Votre participation n'a pas pu être enregistrée. Vérifiez votre connexion.");
      else setStartError(null);
    });
  }

  function selectAnswer(answerId: string) {
    if (!question) return;
    setQuestionError(null);
    setProgress((current) => ({ ...current, answers: { ...current.answers, [question.id]: answerId } }));
    // Démarrage aussi à la première réponse (si « Commencer » avait échoué)
    if (!progressRef.current.isStarted) void ensureStarted();
  }

  function next() {
    if (!question) return;
    if (!progress.answers[question.id]) {
      setQuestionError("Choisissez une réponse pour continuer.");
      return;
    }
    setQuestionError(null);
    if (progress.index < questions.length - 1) go({ index: progress.index + 1 });
    else if (withCaptureStep) go({ step: "capture", index: 0 });
    else void submit();
  }

  function back() {
    setQuestionError(null);
    if (progress.index > 0) go({ index: progress.index - 1 });
    else go({ step: "intro", index: 0 });
  }

  /** Fin du quiz : avec les coordonnées avant le résultat, sans elles après (`contact` absent). */
  async function submit(capture?: { contact: ContactPayload; website: string }) {
    if (isSubmitting) return;
    setSubmitError(null);
    const answerIds = orderedAnswerIds(sanitizeAnswers(progress.answers, questions), questions);
    if (!answerIds) {
      go({
        step: "question",
        index: Math.max(
          0,
          questions.findIndex((q) => !progress.answers[q.id]),
        ),
      });
      return;
    }
    setIsSubmitting(true);
    try {
      if (!(await ensureStarted())) {
        setSubmitError(GENERIC_ERROR);
        return;
      }
      const payload = {
        sessionId: progressRef.current.sessionId,
        answerIds,
        ...(capture ? { contact: capture.contact, website: capture.website } : {}),
        ...progressRef.current.traffic,
      };
      // Délai minimal anti-robot du serveur : on patiente plutôt que d'essuyer un refus
      await wait(remainingDelayMs(progressRef.current.startedAt, Date.now(), questions.length));
      let response = await sendComplete(slug, payload);
      if (!response.ok && response.status === 409) {
        // Participation introuvable (session expirée, déjà terminée) : nouveau démarrage puis nouvel essai
        if (await ensureStarted(true)) {
          await wait(remainingDelayMs(progressRef.current.startedAt, Date.now(), questions.length));
          response = await sendComplete(slug, payload);
        }
      }
      if (response.ok) {
        const submissionId = response.data.submissionId ?? null;
        go({
          step: "result",
          index: 0,
          result: response.data.result,
          submissionId,
          completedAt: Date.now(),
          // Avant le résultat, la capture est faite dans la même requête
          isCaptured: submissionId === null,
          isCaptureDismissed: false,
        });
      } else {
        setSubmitError(response.error);
      }
    } finally {
      setIsSubmitting(false);
    }
  }

  /** Capture différée : délai minimal de 2 s depuis la réception du résultat, puis `capture`. */
  async function capture(contact: ContactPayload, website: string) {
    const { submissionId, sessionId, completedAt } = progressRef.current;
    if (isCapturing || !submissionId) return;
    setCaptureError(null);
    setIsCapturing(true);
    try {
      await wait(remainingCaptureDelayMs(completedAt, Date.now()));
      const response = await sendCapture(slug, { sessionId, submissionId, contact, website });
      if (response.ok) {
        setProgress((current) => ({ ...current, result: response.data.result, isCaptured: true }));
        setCaptureNotice("captured");
      } else {
        setCaptureError(response.error);
      }
    } finally {
      setIsCapturing(false);
    }
  }

  function dismissCapture() {
    setCaptureError(null);
    setProgress((current) => ({ ...current, isCaptureDismissed: true }));
    setCaptureNotice("dismissed");
  }

  if (progress.step === "result" && progress.result) {
    const isOffered = shouldOfferCapture(progress, mode);
    // Capture obligatoire : la confirmation précède la suite débloquée ; sinon, elle remplace le formulaire
    const isUnlockNotice = captureNotice === "captured" && mode === "after_result_required";
    return (
      <ResultView
        result={progress.result}
        theme={theme}
        headingRef={headingRef}
        notice={isUnlockNotice ? <CaptureNotice ref={noticeRef} kind="unlocked" /> : null}
      >
        {isOffered ? (
          <CaptureForm
            capture={content.capture}
            isSubmitting={isCapturing}
            submitError={captureError}
            theme={theme}
            onSubmit={(contact, website) => void capture(contact, website)}
            onDismiss={mode === "after_result_optional" ? dismissCapture : undefined}
          />
        ) : null}
        {captureNotice && !isUnlockNotice ? <CaptureNotice ref={noticeRef} kind={captureNotice} /> : null}
      </ResultView>
    );
  }

  if (progress.step === "capture" && withCaptureStep) {
    return (
      <div className="space-y-8">
        <QuizProgress label="Dernière étape" percent={progressPercent("capture", 0, questions.length)} theme={theme} />
        <CaptureForm
          capture={content.capture}
          isSubmitting={isSubmitting}
          submitError={submitError}
          theme={theme}
          headingRef={headingRef}
          onSubmit={(contact, website) => void submit({ contact, website })}
          onBack={() => go({ step: "question", index: Math.max(0, questions.length - 1) })}
        />
      </div>
    );
  }

  if (progress.step === "question" && question) {
    return (
      <div className="space-y-8">
        <QuizProgress
          label={`Question ${progress.index + 1} sur ${questions.length}`}
          percent={progressPercent("question", progress.index, questions.length, withCaptureStep)}
          theme={theme}
        />
        {startError ? (
          <p role="status" className="text-muted-foreground text-sm">
            {startError}
          </p>
        ) : null}
        <QuestionStep
          key={question.id}
          question={question}
          selectedAnswerId={progress.answers[question.id]}
          isLast={progress.index === questions.length - 1}
          lastLabel={withCaptureStep ? "Continuer" : "Voir mon résultat"}
          error={questionError}
          isSubmitting={!withCaptureStep && isSubmitting}
          submitError={withCaptureStep ? null : submitError}
          theme={theme}
          headingRef={headingRef}
          onSelect={selectAnswer}
          onNext={next}
          onBack={back}
        />
      </div>
    );
  }

  const minutes = Math.max(1, Math.round(questions.length / 3));
  return (
    <section aria-labelledby="quiz-titre" className="space-y-6">
      <div className="space-y-4">
        <h1
          id="quiz-titre"
          ref={headingRef}
          tabIndex={-1}
          className="font-heading font-semibold text-3xl leading-9 outline-none sm:text-4xl sm:leading-11"
        >
          {content.title}
        </h1>
        {content.introduction ? (
          <p className="max-w-[70ch] whitespace-pre-line text-base leading-7">{content.introduction}</p>
        ) : null}
        <p className="text-muted-foreground text-sm">
          {questions.length} question{questions.length > 1 ? "s" : ""} · environ {minutes} minute
          {minutes > 1 ? "s" : ""}
        </p>
      </div>
      <Button
        type="button"
        className={cn("h-12 w-full cursor-pointer px-5 text-base sm:w-auto", theme.solid)}
        disabled={questions.length === 0}
        onClick={begin}
      >
        Commencer
        <ArrowRight aria-hidden />
      </Button>
    </section>
  );
}
