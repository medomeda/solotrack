"use client";

import { ArrowLeft } from "lucide-react";

import { BrandHeader, type BrandPreview } from "@/components/lead-magnets/brand-header";
import { BRAND_COLOR_CLASSES } from "@/lib/brand-colors";
import { buildResultView, type QuizBuilderStep } from "@/lib/quiz-engine";
import { cn } from "@/lib/utils";
import type { QuizContent } from "@/server/schemas/quiz-content";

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
 * Aperçu de la page publique, recalculé à chaque frappe : accueil (Informations, Publication), question en cours
 * (Questions), résultat du profil choisi (Résultats, principe 70/30), écran de capture (Capture).
 * Purement visuel : `inert`, rien n'y est cliquable ni focalisable.
 */
export function QuizPreview(props: QuizPreviewProps) {
  const { brand, device, publicUrl } = props;
  return (
    <figure className="space-y-2">
      <div
        className={cn(
          "overflow-hidden border bg-background",
          device === "mobile" ? "mx-auto w-full max-w-[375px] rounded-[1.5rem] border-4" : "rounded-lg",
        )}
      >
        {device === "desktop" ? (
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
        ) : null}
        <div inert className="select-none">
          <BrandHeader brand={brand} />
          <div className={cn("min-h-80", device === "mobile" ? "px-5 py-6" : "px-8 py-10")}>
            <div className="mx-auto max-w-lg">
              <PreviewBody {...props} />
            </div>
          </div>
        </div>
      </div>
      <figcaption className="text-center text-muted-foreground text-xs">
        Aperçu {device === "mobile" ? "mobile" : "ordinateur"} : ce que verra la répondante
      </figcaption>
    </figure>
  );
}

function PreviewBody({ brand, title, content, step, selectedQuestionId, selectedProfileId }: QuizPreviewProps) {
  const classes = BRAND_COLOR_CLASSES[brand.color];
  const solidButton = cn(
    "flex h-11 w-full items-center justify-center rounded-md px-4 font-medium text-sm",
    classes.solid,
  );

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
          <div className="h-1.5 overflow-hidden rounded-full bg-muted">
            <div
              className={cn("h-full rounded-full", classes.dot)}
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
    const profile =
      content.profiles.find((candidate) => candidate.id === selectedProfileId) ?? content.profiles[0] ?? null;
    if (!profile) return <Placeholder>Ajoutez un profil pour voir sa page de résultat.</Placeholder>;
    const view = buildResultView(profile);
    return (
      <div className="space-y-6">
        <div className="space-y-3">
          <p className="text-muted-foreground text-xs">Votre profil</p>
          <p className="font-heading font-semibold text-2xl leading-8">{view.title || "Titre du résultat"}</p>
          <p className="whitespace-pre-line text-sm leading-6">
            {view.text || "Le texte du résultat : la valeur réellement offerte à la répondante."}
          </p>
        </div>
        {profile.ctaLabel.trim() !== "" || profile.ctaUrl.trim() !== "" ? (
          <div className="space-y-2 border-t border-dashed pt-5">
            <span className={solidButton}>{profile.ctaLabel || "Texte du bouton"}</span>
            {view.ctaUrl === null ? (
              <p className="text-center text-muted-foreground text-xs">Lien manquant ou invalide : bouton masqué</p>
            ) : null}
          </div>
        ) : null}
      </div>
    );
  }

  if (step === "capture") {
    const { capture } = content;
    return (
      <div className="space-y-4">
        <p className="font-heading font-semibold text-xl leading-7">Votre résultat est prêt</p>
        <p className="whitespace-pre-line text-muted-foreground text-sm">{capture.text}</p>
        <FakeField label="Prénom" />
        <FakeField label="E-mail" />
        {capture.heardFrom.enabled ? <FakeField label="Comment nous avez-vous connu ?" /> : null}
        <div className="flex items-start gap-2 text-sm">
          <span aria-hidden className="mt-0.5 size-4 shrink-0 rounded-sm border border-input bg-background" />
          <span className="leading-5">{capture.consentLabel || "Libellé du consentement"}</span>
        </div>
        <span className={solidButton}>Découvrir mon profil</span>
      </div>
    );
  }

  // Informations et Publication : l'accueil du quiz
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
      <span className={solidButton}>Commencer</span>
    </div>
  );
}

function FakeField({ label }: { label: string }) {
  return (
    <div className="space-y-1.5">
      <span className="block font-medium text-sm">{label}</span>
      <span className="block h-10 rounded-md border border-input bg-background" />
    </div>
  );
}

function Placeholder({ children }: { children: string }) {
  return <p className="py-12 text-center text-muted-foreground text-sm">{children}</p>;
}
