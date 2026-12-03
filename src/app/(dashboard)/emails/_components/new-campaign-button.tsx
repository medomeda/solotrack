"use client";

import { useId, useState } from "react";

import { useRouter } from "next/navigation";

import { FilePlus2, LayoutTemplate, Plus } from "lucide-react";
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
import { createCampaignFromTemplateAction } from "@/server/actions/email-templates";
import type { TemplateSummary } from "@/server/services/email-templates";

/** Ce que le choix à la création affiche d'un Modèle. */
export type TemplateChoice = Pick<TemplateSummary, "id" | "name" | "usageCount">;

/**
 * « Nouvelle campagne » (éditeur, admin ; le parent masque sinon). Sans Modèle : crée un brouillon vide et ouvre
 * l'éditeur. Avec au moins un Modèle : propose « Partir d'une page vierge » ou un Modèle (spec Phase 3 §12.4).
 */
export function NewCampaignButton({
  variant = "default",
  label = "Nouvelle campagne",
  templates = [],
}: {
  variant?: "default" | "outline";
  label?: string;
  templates?: readonly TemplateChoice[];
}) {
  const router = useRouter();
  const headingId = useId();
  const [isOpen, setIsOpen] = useState(false);
  /** `"blank"`, l'identifiant du Modèle choisi, ou `null` si rien n'est en cours. */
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

  if (templates.length === 0) {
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

  const optionClass =
    "flex min-h-14 w-full cursor-pointer items-center gap-3 rounded-md border px-3 py-2.5 text-left outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-60";

  return (
    <Dialog open={isOpen} onOpenChange={(next) => (isPending ? undefined : setIsOpen(next))}>
      <DialogTrigger asChild>
        <Button type="button" variant={variant} className="cursor-pointer">
          <Plus />
          {label}
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nouvelle campagne</DialogTitle>
          <DialogDescription>
            Partez d'une page vierge ou d'un Modèle : son objet et son contenu sont copiés dans un nouveau brouillon, le
            Modèle ne change pas.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4">
          <button type="button" className={optionClass} disabled={isPending} onClick={() => void createBlank()}>
            {pendingChoice === "blank" ? (
              <Spinner aria-label="Création en cours" />
            ) : (
              <FilePlus2 className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
            )}
            <span className="font-medium text-sm">Partir d'une page vierge</span>
          </button>
          <section aria-labelledby={headingId} className="grid gap-2">
            <h3 id={headingId} className="font-medium text-muted-foreground text-xs">
              Ou partir d'un Modèle
            </h3>
            <ul className="grid max-h-[50vh] gap-2 overflow-y-auto">
              {templates.map((template) => (
                <li key={template.id}>
                  <button
                    type="button"
                    className={optionClass}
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
        </div>
      </DialogContent>
    </Dialog>
  );
}
