"use client";

import { useId, useState } from "react";

import { useRouter } from "next/navigation";

import { FilePlus2, FileText, LayoutTemplate, Plus } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { describeEmailError, describeTemplateError, templateUsageLabel } from "@/lib/email-ui";
import { createCampaignAction } from "@/server/actions/email-campaigns";
import { createCampaignFromStarterAction, createCampaignFromTemplateAction } from "@/server/actions/email-templates";
import type { StarterTemplateSummary } from "@/server/email/starter-templates";
import type { TemplateSummary } from "@/server/services/email-templates";

/** Ce que le choix à la création affiche d'un Modèle. */
export type TemplateChoice = Pick<TemplateSummary, "id" | "name" | "usageCount">;

/** Ce que le choix à la création affiche d'un Modèle de départ (fourni par la plateforme). */
export type StarterChoice = Pick<StarterTemplateSummary, "key" | "name" | "description">;

const OPTION_CLASS =
  "flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";

/**
 * « Nouvelle campagne » (éditeur, admin ; le parent masque sinon). Ouvre toujours un dialogue (spec Phase 3
 * §12 bis.4) : « Partir d'une page vierge », puis « Vos Modèles » (s'il y en a), puis « Modèles de départ ».
 * Sans aucun choix possible (cas théorique), crée directement un brouillon vide.
 */
export function NewCampaignButton({
  variant = "default",
  label = "Nouvelle campagne",
  templates = [],
  starters = [],
}: {
  variant?: "default" | "outline";
  label?: string;
  templates?: readonly TemplateChoice[];
  starters?: readonly StarterChoice[];
}) {
  const router = useRouter();
  const templatesHeadingId = useId();
  const startersHeadingId = useId();
  const [isOpen, setIsOpen] = useState(false);
  /** `"blank"`, l'identifiant (UUID) du Modèle, la clé `starter:…` du Modèle de départ, ou `null` si rien n'est en cours. */
  const [pendingChoice, setPendingChoice] = useState<string | null>(null);
  const isPending = pendingChoice !== null;

  async function createBlank() {
    if (isPending) return;
    setPendingChoice("blank");
    const result = await createCampaignAction({});
    if (result.success) {
      router.push(`/emails/campagnes/${result.data.id}`);
      return;
    }
    setPendingChoice(null);
    toast.error(describeEmailError(result));
  }

  async function createFromTemplate(template: TemplateChoice) {
    if (isPending) return;
    setPendingChoice(template.id);
    const result = await createCampaignFromTemplateAction({ templateId: template.id });
    if (result.success) {
      router.push(`/emails/campagnes/${result.data.id}`);
      return;
    }
    setPendingChoice(null);
    toast.error(describeTemplateError(result));
    if (result.code === "NOT_FOUND") router.refresh();
  }

  async function createFromStarter(starter: StarterChoice) {
    if (isPending) return;
    setPendingChoice(starter.key);
    const result = await createCampaignFromStarterAction({ starterKey: starter.key });
    if (result.success) {
      router.push(`/emails/campagnes/${result.data.id}`);
      return;
    }
    setPendingChoice(null);
    // Clé inconnue (Modèle de départ retiré entre-temps) : le serveur répond `VALIDATION`
    const isGone = result.code === "VALIDATION" || result.code === "NOT_FOUND";
    toast.error(
      isGone ? "Ce Modèle de départ n'est plus disponible : rechargez la page." : describeTemplateError(result),
    );
    if (isGone) router.refresh();
  }

  if (templates.length === 0 && starters.length === 0) {
    return (
      <Button
        type="button"
        variant={variant}
        className="cursor-pointer"
        disabled={isPending}
        onClick={() => void createBlank()}
      >
        {isPending ? <Spinner aria-label="Création en cours" /> : <Plus />}
        {label}
      </Button>
    );
  }

  return (
    <Dialog open={isOpen} onOpenChange={(next) => (isPending ? undefined : setIsOpen(next))}>
      <DialogTrigger asChild>
        <Button type="button" variant={variant} className="cursor-pointer">
          <Plus />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nouvelle campagne</DialogTitle>
          <DialogDescription>
            Partez d'une page vierge ou d'un Modèle : son objet et son contenu sont copiés dans un nouveau brouillon, le
            Modèle ne change pas.
          </DialogDescription>
        </DialogHeader>
        <div className="-mx-1 grid min-h-0 gap-5 overflow-y-auto px-1 py-1">
          <button type="button" className={OPTION_CLASS} disabled={isPending} onClick={() => void createBlank()}>
            {pendingChoice === "blank" ? (
              <Spinner aria-label="Création en cours" />
            ) : (
              <FilePlus2 className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
            )}
            <span className="font-medium text-sm">Partir d'une page vierge</span>
          </button>
          {templates.length > 0 ? (
            <section aria-labelledby={templatesHeadingId} className="grid gap-2">
              <h3 id={templatesHeadingId} className="font-medium text-muted-foreground text-xs">
                Vos Modèles
              </h3>
              <ul className="grid gap-2">
                {templates.map((template) => (
                  <li key={template.id}>
                    <button
                      type="button"
                      className={OPTION_CLASS}
                      disabled={isPending}
                      onClick={() => void createFromTemplate(template)}
                    >
                      {pendingChoice === template.id ? (
                        <Spinner aria-label="Création en cours" />
                      ) : (
                        <LayoutTemplate
                          className="size-4 shrink-0 text-muted-foreground"
                          strokeWidth={1.75}
                          aria-hidden
                        />
                      )}
                      <span className="min-w-0">
                        <span className="block break-words font-medium text-sm">{template.name}</span>
                        <span className="block text-muted-foreground text-xs">
                          {templateUsageLabel(template.usageCount)}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {starters.length > 0 ? (
            <section aria-labelledby={startersHeadingId} className="grid gap-2">
              <h3 id={startersHeadingId} className="font-medium text-muted-foreground text-xs">
                Modèles de départ
              </h3>
              <ul className="grid gap-2">
                {starters.map((starter) => (
                  <li key={starter.key}>
                    <button
                      type="button"
                      className={OPTION_CLASS}
                      disabled={isPending}
                      onClick={() => void createFromStarter(starter)}
                    >
                      {pendingChoice === starter.key ? (
                        <Spinner aria-label="Création en cours" />
                      ) : (
                        <FileText className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
                      )}
                      <span className="min-w-0">
                        <span className="block break-words font-medium text-sm">{starter.name}</span>
                        <span className="block text-muted-foreground text-xs">{starter.description}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </DialogContent>
    </Dialog>
  );
}
