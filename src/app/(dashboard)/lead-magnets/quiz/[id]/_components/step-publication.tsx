"use client";

import { ArrowRight, Check, CircleAlert, Copy, ExternalLink, TriangleAlert } from "lucide-react";
import { toast } from "sonner";

import { QuizStatusBadge, UnpublishedChangesBadge } from "@/components/lead-magnets/quiz-status-badge";
import { Panel } from "@/components/panel";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { buildShareLinks, QUIZ_STEP_LABELS } from "@/lib/quiz-builder";
import type { PublishIssue, QuizScoreWarning } from "@/lib/quiz-engine";
import type { QuizDisplayStatus } from "@/server/services/quizzes";

type StepPublicationProps = {
  title: string;
  slug: string;
  publicUrl: string;
  displayStatus: QuizDisplayStatus;
  hasUnpublishedChanges: boolean;
  latestVersionNumber: number | null;
  issues: readonly PublishIssue[];
  /** Avertissements non bloquants du mode « par plage de score » (chevauchement, plage jamais obtenue). */
  warnings: readonly QuizScoreWarning[];
  canPublish: boolean;
  canUnpublish: boolean;
  isPublishing: boolean;
  onPublish: () => void;
  onUnpublish: () => void;
  onGoToIssue: (issue: PublishIssue) => void;
  onGoToWarning: (warning: QuizScoreWarning) => void;
};

async function copy(text: string, label: string) {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(label);
  } catch {
    toast.error("Copie impossible : sélectionnez le lien et copiez-le à la main.");
  }
}

function publishLabel(displayStatus: QuizDisplayStatus): string {
  return displayStatus === "draft" ? "Publier" : "Republier";
}

function publicationNote(status: QuizDisplayStatus, hasChanges: boolean, version: number | null): string {
  if (status === "published") {
    return hasChanges
      ? `La version ${version ?? 1} est en ligne. Vos modifications ne seront visibles qu'après avoir republié.`
      : `La version ${version ?? 1} est en ligne et à jour.`;
  }
  if (status === "unpublished") return "Le quiz est dépublié : son lien affiche « Ce quiz n'est pas disponible ».";
  if (status === "archived") return "Le quiz est archivé : lecture seule, lien coupé.";
  return "Brouillon : le lien public ne montre rien tant que le quiz n'est pas publié.";
}

/** Étape 6 : problèmes bloquants (chacun renvoie à son étape), publication, lien public et partage par canal. */
export function StepPublication(props: StepPublicationProps) {
  const { issues, warnings, displayStatus } = props;
  const isLive = displayStatus === "published";
  const isUpToDate = isLive && !props.hasUnpublishedChanges;
  const shareLinks = buildShareLinks(props.publicUrl, props.slug, props.title);

  return (
    <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <Panel
        title="Avant de publier"
        description={
          issues.length === 0
            ? "Tout est prêt"
            : `${issues.length} problème${issues.length > 1 ? "s" : ""} bloquant${issues.length > 1 ? "s" : ""} à corriger`
        }
      >
        {issues.length === 0 ? (
          <p className="flex items-center gap-2 text-sm">
            <Check className="size-4 text-success" strokeWidth={1.75} aria-hidden />
            Aucun problème bloquant : le quiz peut être publié.
          </p>
        ) : (
          <ul aria-label="Problèmes bloquants" className="divide-y border-y">
            {issues.map((issue) => (
              <li
                key={`${issue.code}-${issue.questionId ?? ""}-${issue.answerId ?? ""}-${issue.profileId ?? ""}-${issue.extraFieldId ?? ""}-${issue.message}`}
                className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2.5"
              >
                <span className="flex min-w-0 flex-1 basis-56 items-start gap-2 text-sm">
                  <CircleAlert className="mt-0.5 size-4 shrink-0 text-warning" strokeWidth={1.75} aria-hidden />
                  <span>
                    <span className="block text-muted-foreground text-xs">{QUIZ_STEP_LABELS[issue.step]}</span>
                    {issue.message}
                  </span>
                </span>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="cursor-pointer"
                  onClick={() => props.onGoToIssue(issue)}
                  aria-label={`Corriger : ${issue.message}`}
                >
                  Corriger
                  <ArrowRight />
                </Button>
              </li>
            ))}
          </ul>
        )}
        {warnings.length > 0 ? (
          <div className="space-y-2 pt-4">
            <h4 className="font-medium text-sm">À vérifier, sans bloquer la publication</h4>
            <ul aria-label="Avertissements" className="divide-y border-y">
              {warnings.map((warning) => (
                <li
                  key={
                    warning.code === "RANGE_OVERLAP" ? `overlap-${warning.from}` : `unreachable-${warning.profileId}`
                  }
                  className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1 py-2.5"
                >
                  <span className="flex min-w-0 flex-1 basis-56 items-start gap-2 text-sm">
                    <TriangleAlert className="mt-0.5 size-4 shrink-0 text-warning" strokeWidth={1.75} aria-hidden />
                    <span>
                      <span className="block text-muted-foreground text-xs">{QUIZ_STEP_LABELS.resultats}</span>
                      {warning.message}
                    </span>
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="cursor-pointer"
                    onClick={() => props.onGoToWarning(warning)}
                    aria-label={`Voir : ${warning.message}`}
                  >
                    Voir
                    <ArrowRight />
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Panel>

      <div className="space-y-10">
        <Panel
          title="Publication"
          description={publicationNote(displayStatus, props.hasUnpublishedChanges, props.latestVersionNumber)}
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <span className="flex flex-wrap items-center gap-1.5">
              <QuizStatusBadge status={displayStatus} />
              {props.hasUnpublishedChanges && displayStatus !== "archived" ? <UnpublishedChangesBadge /> : null}
            </span>
            <span className="flex flex-wrap gap-2">
              {props.canUnpublish && isLive ? (
                <Button type="button" variant="outline" className="cursor-pointer" onClick={props.onUnpublish}>
                  Dépublier
                </Button>
              ) : null}
              {props.canPublish ? (
                <Button
                  type="button"
                  className="cursor-pointer"
                  disabled={props.isPublishing || issues.length > 0 || isUpToDate}
                  onClick={props.onPublish}
                  aria-describedby={issues.length > 0 ? "publish-blocked" : undefined}
                >
                  {props.isPublishing ? <Spinner aria-label="Publication en cours" /> : null}
                  {publishLabel(displayStatus)}
                </Button>
              ) : null}
            </span>
          </div>
          {issues.length > 0 && props.canPublish ? (
            <p id="publish-blocked" className="text-muted-foreground text-xs">
              Corrigez les problèmes bloquants pour pouvoir publier.
            </p>
          ) : null}
        </Panel>

        <Panel
          title="Lien public"
          description={
            isLive ? "À partager : il sert toujours la dernière version publiée" : "Actif après la publication"
          }
        >
          <div className="flex flex-wrap items-center gap-2 rounded-md border bg-card px-3 py-2 text-sm">
            <span className={`min-w-0 flex-1 break-all ${isLive ? "" : "text-muted-foreground"}`}>
              {props.publicUrl}
            </span>
            {isLive ? (
              <span className="flex gap-1">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="cursor-pointer"
                  onClick={() => void copy(props.publicUrl, "Lien public copié")}
                >
                  <Copy />
                  Copier
                </Button>
                <Button asChild variant="ghost" size="sm" className="cursor-pointer">
                  <a href={props.publicUrl} target="_blank" rel="noopener noreferrer">
                    <ExternalLink />
                    Ouvrir
                  </a>
                </Button>
              </span>
            ) : null}
          </div>
        </Panel>

        {isLive ? (
          <Panel
            title="Partager par canal"
            description="Chaque lien porte ses paramètres UTM : l'origine du trafic apparaît dans les statistiques"
          >
            <ul aria-label="Liens de partage" className="divide-y border-y">
              {shareLinks.map((link) => (
                <li key={link.channel} className="space-y-1.5 py-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium text-sm">{link.label}</span>
                    <span className="flex gap-1">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="cursor-pointer"
                        aria-label={`Copier le lien ${link.label}`}
                        onClick={() => void copy(link.trackedUrl, `Lien ${link.label} copié`)}
                      >
                        <Copy />
                        Copier
                      </Button>
                      {link.shareUrl ? (
                        <Button asChild variant="ghost" size="sm" className="cursor-pointer">
                          <a
                            href={link.shareUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            aria-label={`Partager sur ${link.label}`}
                          >
                            <ExternalLink />
                            Partager
                          </a>
                        </Button>
                      ) : null}
                    </span>
                  </div>
                  <p className="break-all text-muted-foreground text-xs">{link.trackedUrl}</p>
                </li>
              ))}
            </ul>
          </Panel>
        ) : null}
      </div>
    </div>
  );
}
