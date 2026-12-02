"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Mail, ShieldCheck } from "lucide-react";
import { toast } from "sonner";

import { AttestationPanel } from "@/app/(dashboard)/emails/consentement/_components/attestation-panel";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { describeEmailError } from "@/lib/email-ui";
import { createCampaignFromSelectionAction } from "@/server/actions/email-campaigns";

import type { BulkScopeChoice } from "./bulk-actions";
import { formatCount, pluralize } from "./contact-list-helpers";

function wireScope(scope: BulkScopeChoice) {
  return scope.kind === "ids"
    ? { kind: "ids" as const, ids: scope.ids }
    : { kind: "filter" as const, query: scope.filters, expectedCount: scope.count };
}

/**
 * Actions groupées « e-mail » : « Envoyer une campagne » (brouillon à liste fixe, ouvre l'éditeur ; n'envoie rien) et,
 * pour l'admin, « Enregistrer un consentement » (attestation en masse).
 */
export function BulkEmailActions({
  scope,
  canConfigure,
  onDone,
  onStale,
}: {
  scope: BulkScopeChoice;
  canConfigure: boolean;
  onDone: () => void;
  onStale: () => void;
}) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);
  const [isAttestOpen, setIsAttestOpen] = useState(false);

  async function createDraft() {
    if (isPending) return;
    setIsPending(true);
    const result = await createCampaignFromSelectionAction({ scope: wireScope(scope) });
    setIsPending(false);
    if (result.success) {
      toast.success(
        `Brouillon créé avec ${formatCount(result.data.selectionCount)} ${pluralize(result.data.selectionCount, "contact", "contacts")}`,
      );
      onDone();
      router.push(`/emails/campagnes/${result.data.id}?etape=destinataires`);
      return;
    }
    if (result.details?.currentCount !== undefined) {
      toast.error(
        `La liste a changé : ${formatCount(result.details.currentCount)} ${pluralize(result.details.currentCount, "contact correspond", "contacts correspondent")} maintenant. Rechargez la liste puis recommencez.`,
      );
      onStale();
      router.refresh();
      return;
    }
    toast.error(describeEmailError(result));
  }

  const count = scope.kind === "ids" ? scope.ids.length : scope.count;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className="cursor-pointer"
        disabled={isPending}
        onClick={() => void createDraft()}
      >
        {isPending ? <Spinner aria-label="Création du brouillon" /> : <Mail />}
        Envoyer une campagne
      </Button>
      {canConfigure ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="cursor-pointer"
          onClick={() => setIsAttestOpen(true)}
        >
          <ShieldCheck />
          Enregistrer un consentement
        </Button>
      ) : null}
      {isAttestOpen ? (
        <Dialog open onOpenChange={(open) => (open ? undefined : setIsAttestOpen(false))}>
          <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
            <DialogHeader>
              <DialogTitle>Consentement attesté</DialogTitle>
              <DialogDescription>
                {formatCount(count)} {pluralize(count, "contact concerné", "contacts concernés")} par cette sélection.
              </DialogDescription>
            </DialogHeader>
            <AttestationPanel
              refreshOnDone
              scope={wireScope(scope)}
              scopeLabel="Sélection depuis la Liste des contacts"
            />
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
