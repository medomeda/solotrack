"use client";

import { ArrowLeft, Check, ChevronDown, Lock } from "lucide-react";

import { BrandHeader, type BrandPreview } from "@/components/lead-magnets/brand-header";
import { QuizScore } from "@/components/lead-magnets/quiz-score";
import { BRAND_COLOR_CLASSES, type BrandColorClasses } from "@/lib/brand-colors";
import {
  buildResultView,
  isResultLocked,
  type QuizBuilderStep,
  type QuizResultScore,
  quizScoreBounds,
  resultScoreOf,
} from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";
import type { QuizCapture, QuizContent, QuizProfile } from "@/server/schemas/quiz-content";

import { PhoneFrame } from "./phone-frame";
import { exampleScoreFor } from "./score-ranges";

export type PreviewDevice = "desktop" | "mobile";

type QuizPreviewProps = {
  brand: BrandPreview;
  title: string;
  content: QuizContent;
  step: QuizBuilderStep;
  selectedQuestionId: string | null;
  selectedProfileId: string | null;
  device: PreviewDevice;
  publicUrl: string;
};

/**
 * Aperçu de la page publique, recalculé à chaque frappe : accueil (Informations, Profils, Publication), question en
 * cours (Questions), résultat du profil choisi (Résultats), parcours de capture selon son moment (Capture).
 * Ordinateur : fenêtre de navigateur ; mobile : cadre de téléphone à taille réelle mis à l'échelle.
 * Purement visuel : `inert`, rien n'y est cliquable ni focalisable.
 */
export function QuizPreview(props: QuizPreviewProps) {
  const { brand, device, publicUrl } = props;
  const page = (
    <div inert className="select-none">
      <BrandHeader brand={brand} />
      <div className={device === "mobile" ? "px-5 py-6" : "min-h-80 px-8 py-10"}>
        <div className="mx-auto max-w-lg">
          <PreviewBody {...props} />
        </div>
      </div>
    </div>
  );

  return (
    <figure className="space-y-2">
      {device === "mobile" ? (
        <PhoneFrame>{page}</PhoneFrame>
      ) : (
        <div className="overflow-hidden rounded-lg border bg-background">
          <div className="flex items-center gap-3 border-b bg-muted/60 px-3 py-2">
            <span aria-hidden className="flex gap-1.5">
              <span className="size-2.5 rounded-full bg-border" />
              <span className="size-2.5 rounded-full bg-border" />
              <span className="size-2.5 rounded-full bg-border" />
            </span>
            <span className="min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap rounded-md bg-background px-3 py-1 text-muted-foreground text-xs">
              {publicUrl}
            </span>
          </div>
          <div className="max-h-[70vh] overflow-y-auto">{page}</div>
        </div>
      )}
      <figcaption className="text-center text-muted-foreground text-xs">
        {device === "mobile"
          ? "Aperçu mobile (écran de 390 points) : ce que verra la répondante"
          : "Aperçu ordinateur : ce que verra la répondante"}
      </figcaption>
    </figure>
  );
}

function PreviewBody({ brand, title, content, step, selectedQuestionId, selectedProfileId }: QuizPreviewProps) {
  const theme = BRAND_COLOR_CLASSES[brand.color];
  const profile =
    content.profiles.find((candidate) => candidate.id === selectedProfileId) ?? content.profiles[0] ?? null;
  // Score d'exemple du profil montré (milieu de sa plage), seulement si le quiz affiche le score (mode « plages »)
  const score = profile
    ? resultScoreOf(content, { totalScore: exampleScoreFor(content, profile), maxScore: quizScoreBounds(content).max })
    : null;

  if (step === "questions") {
    const index = Math.max(
      content.questions.findIndex((question) => question.id === selectedQuestionId),
      0,
    );
    const question = content.questions[index];
    if (!question) return <Placeholder>Ajoutez une question pour la voir ici.</Placeholder>;
    const total = content.questions.length;
    return (
      <div className="space-y-5">
        <div className="space-y-1.5">
          <p className="text-muted-foreground text-xs tabular-nums">
            Question {index + 1} sur {total}
          </p>
          <div className={cn("h-1.5 overflow-hidden rounded-full", theme.track)}>
            <div
              className={cn("h-full rounded-full", theme.dot)}
              style={{ width: `${((index + 1) / total) * 100}%` }}
            />
          </div>
        </div>
        <p className="whitespace-pre-line font-heading font-semibold text-xl leading-7">
          {question.text || "Texte de la question"}
        </p>
        <ul className="space-y-2">
          {question.answers.length === 0 ? (
            <li className="text-muted-foreground text-sm">Aucune réponse pour l'instant.</li>
          ) : (
            question.answers.map((answer, answerIndex) => (
              <li key={answer.id} className="rounded-md border bg-card px-4 py-3 text-sm">
                {answer.text || `Réponse ${answerIndex + 1}`}
              </li>
            ))
          )}
        </ul>
        {index > 0 ? (
          <p className="flex items-center gap-1 text-muted-foreground text-sm">
            <ArrowLeft className="size-4" strokeWidth={1.75} aria-hidden />
            Question précédente
          </p>
        ) : null}
      </div>
    );
  }

  if (step === "resultats") {
    if (!profile) return <Placeholder>Ajoutez un profil pour voir sa page de résultat.</Placeholder>;
    // Étape Résultats : la page complète (telle qu'après la capture), pour relire tout ce qui est rédigé
    return (
      <ResultPreview
        profile={profile}
        theme={theme}
        score={score}
        isLocked={false}
        showLockHint={isResultLocked(content.capture.mode)}
      />
    );
  }

  if (step === "capture") {
    const { capture } = content;
    if (capture.mode === "before_result") {
      return (
        <div className="space-y-4">
          <p className="font-heading font-semibold text-xl leading-7">Votre résultat est prêt</p>
          <CaptureFormPreview capture={capture} theme={theme} submitLabel="Découvrir mon profil" />
        </div>
      );
    }
    const isLocked = isResultLocked(capture.mode);
    return (
      <div className="space-y-8">
        {profile ? (
          <ResultPreview profile={profile} theme={theme} score={score} isLocked={isLocked} showLockHint={false} />
        ) : (
          <Placeholder>Ajoutez un profil pour voir sa page de résultat.</Placeholder>
        )}
        <div className="space-y-4 border-t pt-6">
          <CaptureFormPreview
            capture={capture}
            theme={theme}
            submitLabel={isLocked ? "Débloquer la suite" : "Envoyer"}
            hasDecline={!isLocked}
          />
        </div>
      </div>
    );
  }

  // Informations, Profils et Publication : l'accueil du quiz
  const count = content.questions.length;
  return (
    <div className="space-y-5">
      <p className="font-heading font-semibold text-3xl leading-9">{title.trim() || "Titre du quiz"}</p>
      <p className="whitespace-pre-line text-sm leading-6">
        {content.introduction || "Le texte d'introduction donne envie de commencer."}
      </p>
      <p className="text-muted-foreground text-xs tabular-nums">
        {count} question{count > 1 ? "s" : ""}, une à la fois
      </p>
      <span className={solidButtonClass(theme)}>Commencer</span>
    </div>
  );
}

function solidButtonClass(theme: BrandColorClasses): string {
  return cn("flex h-11 w-full items-center justify-center rounded-md px-4 font-medium text-sm", theme.solid);
}

const RESULT_LISTS = [
  { key: "strengths", label: "Vos forces", shortLabel: "vos forces" },
  { key: "improvements", label: "Vos axes de progrès", shortLabel: "vos axes de progrès" },
  { key: "recommendations", label: "Nos recommandations", shortLabel: "nos recommandations" },
] as const;

/** Page de résultat : titre et texte, puis listes et appel à l'action (ou leur emplacement verrouillé). */
function ResultPreview({
  profile,
  theme,
  score,
  isLocked,
  showLockHint,
}: {
  profile: QuizProfile;
  theme: BrandColorClasses;
  /** Score d'exemple (mode « par plage de score » avec affichage du score), jamais verrouillé. */
  score: QuizResultScore | null;
  isLocked: boolean;
  /** Étape Résultats en mode obligatoire : rappelle ce qui n'apparaît qu'après la capture. */
  showLockHint: boolean;
}) {
  const view = buildResultView(profile, { isLocked: false, score });
  const details = view.details;
  const lists = RESULT_LISTS.map((list) => ({ ...list, items: details?.[list.key] ?? [] })).filter(
    (list) => list.items.length > 0,
  );
  const hasCta = profile.ctaLabel.trim() !== "" || profile.ctaUrl.trim() !== "";
  const lockedParts = [
    ...lists.map((list) => list.shortLabel),
    ...(details?.ctaUrl ? [`le bouton « ${details.ctaLabel ?? "En savoir plus"} »`] : []),
  ];

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <p className={cn("font-medium text-xs", theme.text)}>Votre profil</p>
        <p className="font-heading font-semibold text-2xl leading-8">{view.title || "Titre du résultat"}</p>
        {view.score ? (
          <QuizScore total={view.score.total} max={view.score.max} theme={theme} note="Exemple pour ce profil" />
        ) : null}
        <p className="whitespace-pre-line text-sm leading-6">
          {view.text || "Le texte du résultat : la valeur réellement offerte à la répondante."}
        </p>
      </div>

      {isLocked ? (
        <div className="space-y-2 rounded-md border border-dashed px-4 py-4">
          <p className="flex items-center gap-2 font-medium text-sm">
            <Lock className="size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            La suite de votre résultat
          </p>
          <p className="text-muted-foreground text-xs leading-5">
            {lockedParts.length > 0
              ? `${capitalize(lockedParts.join(", "))} : accessible après l'envoi du formulaire ci-dessous.`
              : "Rien à débloquer pour ce profil : ajoutez une force, un axe de progrès, une recommandation ou un appel à l'action."}
          </p>
        </div>
      ) : (
        <>
          {showLockHint && (lists.length > 0 || hasCta) ? (
            <p className="flex items-center gap-1.5 border-t border-dashed pt-4 text-muted-foreground text-xs">
              <Lock className="size-3.5 shrink-0" strokeWidth={1.75} aria-hidden />
              Affiché après la capture
            </p>
          ) : null}
          {lists.map((list) => (
            <div key={list.key} className="space-y-2">
              <p className="font-semibold text-sm">{list.label}</p>
              <ul className="space-y-1.5">
                {list.items.map((item, index) => (
                  // biome-ignore lint/suspicious/noArrayIndexKey: éléments de liste sans identifiant
                  <li key={index} className="flex items-start gap-2 text-sm leading-6">
                    <Check className={cn("mt-1 size-4 shrink-0", theme.text)} strokeWidth={1.75} aria-hidden />
                    {item}
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {hasCta ? (
            <div className="space-y-2">
              <span className={solidButtonClass(theme)}>{profile.ctaLabel || "Texte du bouton"}</span>
              {details?.ctaUrl == null ? (
                <p className="text-center text-muted-foreground text-xs">Lien manquant ou invalide : bouton masqué</p>
              ) : null}
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}

const FIELD_LABELS = { firstName: "Prénom", lastName: "Nom", phone: "Téléphone" } as const;

/** Formulaire de capture tel que configuré : e-mail toujours, champs demandés, complémentaires, consentement. */
function CaptureFormPreview({
  capture,
  theme,
  submitLabel,
  hasDecline = false,
}: {
  capture: QuizCapture;
  theme: BrandColorClasses;
  submitLabel: string;
  hasDecline?: boolean;
}) {
  const contactFields = (["firstName", "lastName", "phone"] as const).filter((key) => capture.fields[key] !== "hidden");
  return (
    <div className="space-y-4">
      {capture.text.trim() ? <p className="whitespace-pre-line text-muted-foreground text-sm">{capture.text}</p> : null}
      {contactFields.includes("firstName") ? (
        <FakeField label="Prénom" isOptional={capture.fields.firstName === "optional"} />
      ) : null}
      {contactFields.includes("lastName") ? (
        <FakeField label="Nom" isOptional={capture.fields.lastName === "optional"} />
      ) : null}
      <FakeField label="E-mail" isOptional={false} />
      {contactFields.includes("phone") ? (
        <FakeField label={FIELD_LABELS.phone} isOptional={capture.fields.phone === "optional"} />
      ) : null}
      {capture.extraFields.map((field, index) => (
        <FakeField
          key={field.id}
          label={field.label.trim() || `Champ complémentaire ${index + 1}`}
          isOptional={!field.required}
          isSelect={field.type === "choice"}
        />
      ))}
      {capture.heardFrom.enabled ? <FakeField label="Comment nous avez-vous connu ?" isOptional isSelect /> : null}
      <div className="flex items-start gap-2 text-sm">
        <span aria-hidden className="mt-0.5 size-4 shrink-0 rounded-sm border border-input bg-background" />
        <span className="leading-5">{capture.consentLabel || "Libellé du consentement"}</span>
      </div>
      <span className={solidButtonClass(theme)}>{submitLabel}</span>
      {hasDecline ? <p className="text-center text-muted-foreground text-sm underline">Non merci</p> : null}
    </div>
  );
}

function FakeField({
  label,
  isOptional,
  isSelect = false,
}: {
  label: string;
  isOptional: boolean;
  isSelect?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <span className="block font-medium text-sm">
        {label}
        {isOptional ? <span className="font-normal text-muted-foreground"> (facultatif)</span> : null}
      </span>
      <span className="flex h-10 items-center justify-end rounded-md border border-input bg-background px-3">
        {isSelect ? <ChevronDown className="size-4 text-muted-foreground" strokeWidth={1.75} aria-hidden /> : null}
      </span>
    </div>
  );
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function Placeholder({ children }: { children: string }) {
  return <p className="py-12 text-center text-muted-foreground text-sm">{children}</p>;
}
