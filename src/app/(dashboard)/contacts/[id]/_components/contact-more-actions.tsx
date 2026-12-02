"use client";

import { useState } from "react";

import Link from "next/link";

import { Ellipsis, FilePlus, Mail } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { describeEmailError } from "@/lib/email-ui";
import { addContactsToCampaignAction, listCampaignsAction } from "@/server/actions/email-campaigns";
import type { CampaignSummary } from "@/server/services/email-campaigns";

type Choices = { kind: "loading" } | { kind: "error"; message: string } | { kind: "ready"; drafts: CampaignSummary[] };

/** « Plus d'actions » de la fiche : « Ajouter à une campagne » (brouillon existant ou nouveau). N'envoie RIEN. */
export function ContactMoreActions({ contactId }: { contactId: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const [choices, setChoices] = useState<Choices>({ kind: "loading" });
  const [isPending, setIsPending] = useState(false);
  const [createdId, setCreatedId] = useState<string | null>(null);

  async function open() {
    setIsOpen(true);
    setChoices({ kind: "loading" });
    const result = await listCampaignsAction({});
    if (result.success) {
      // Un brouillon n'accepte une liste fixe que sans ciblage ou avec une sélection
      const drafts = result.data.filter(
        (campaign) =>
          campaign.status === "draft" && (campaign.targetMode === null || campaign.targetMode === "selection"),
      );
      setChoices({ kind: "ready", drafts });
    } else {
      setChoices({ kind: "error", message: describeEmailError(result) });
    }
  }

  async function add(campaignId?: string) {
    if (isPending) return;
    setIsPending(true);
    const result = await addContactsToCampaignAction({ contactIds: [contactId], campaignId });
    setIsPending(false);
    if (!result.success) {
      toast.error(describeEmailError(result));
      return;
    }
    setIsOpen(false);
    toast.success("Contact ajouté au brouillon. Rien n'a été envoyé.", {
      description: "Ouvrez la campagne pour l'envoyer.",
    });
    setCreatedId(result.data.id);
  }

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="outline" className="cursor-pointer">
            <Ellipsis />
            Plus d'actions
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem className="cursor-pointer" onSelect={() => void open()}>
            <Mail />
            Ajouter à une campagne
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>

      {createdId ? (
        <p role="status" className="basis-full text-sm">
          Ajouté au brouillon.{" "}
          <Link
            href={`/emails/campagnes/${createdId}`}
            className="cursor-pointer text-primary underline underline-offset-4"
          >
            Ouvrir la campagne
          </Link>
        </p>
      ) : null}

      <Dialog open={isOpen} onOpenChange={setIsOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Ajouter à une campagne</DialogTitle>
            <DialogDescription>
              Le contact rejoint la liste d'un brouillon. Rien n'est envoyé : il faut ensuite ouvrir la campagne et
              l'envoyer.
            </DialogDescription>
          </DialogHeader>
          {choices.kind === "loading" ? (
            <Skeleton className="h-24 w-full" aria-label="Chargement des brouillons" />
          ) : null}
          {choices.kind === "error" ? (
            <p role="alert" className="text-destructive text-sm">
              {choices.message}
            </p>
          ) : null}
          {choices.kind === "ready" ? (
            <ul className="space-y-2">
              {choices.drafts.map((draft) => (
                <li key={draft.id}>
                  <Button
                    type="button"
                    variant="outline"
                    className="h-auto min-h-11 w-full cursor-pointer justify-start whitespace-normal py-2 text-left"
                    disabled={isPending}
                    onClick={() => void add(draft.id)}
                  >
                    <span className="min-w-0">
                      <span className="block font-medium">{draft.name}</span>
                      <span className="block truncate font-normal text-muted-foreground text-xs">
                        {draft.subject || "Sans objet"}
                      </span>
                    </span>
                  </Button>
                </li>
              ))}
              <li>
                <Button
                  type="button"
                  className="min-h-11 w-full cursor-pointer"
                  disabled={isPending}
                  onClick={() => void add()}
                >
                  <FilePlus />
                  Nouveau brouillon
                </Button>
              </li>
            </ul>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
