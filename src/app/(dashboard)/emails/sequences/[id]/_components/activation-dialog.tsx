"use client";

import { useState } from "react";

import { useRouter } from "next/navigation";

import { Play } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Spinner } from "@/components/ui/spinner";
import { describeSequenceError, formatNumber, plural } from "@/lib/email-ui";
import { activateSequenceAction } from "@/server/actions/email-sequences";
import type { SequenceDetail } from "@/server/services/email-sequences";

import { ActivationIssues } from "./activation-issues";

/** Qui sera inscrit : seulement les événements postérieurs à l'activation (ADR 009 §2). */
function enrollmentRule(trigger: SequenceDetail["trigger"]): string {
  if (trigger?.type === "quiz_completed") {
    return `Seules les personnes qui termineront le quiz${trigger.name ? ` « ${trigger.name} »` : ""} après l'activation seront inscrites : les réponses déjà reçues ne déclenchent rien.`;
  }
  if (trigger?.type === "tag_added") {
    return `Seuls les contacts qui recevront l'Étiquette${trigger.name ? ` « ${trigger.name} »` : ""} après l'activation seront inscrits : ceux qui la portent déjà ne le sont pas.`;
  }
  return "Seuls les contacts qui recevront l'Étiquette (ou termineront le quiz) après l'activation seront inscrits.";
}

/**
 * Dialogue d'activation (admin) : problèmes bloquants avec « Corriger », avertissements, règle d'inscription. Sert aussi
 * à réactiver une Séquence en pause (les inscrits reprennent sans rafale).
 */
export function ActivationDialog({
  sequence,
  open,
  onOpenChange,
}: {
  sequence: Pick<SequenceDetail, "id" | "name" | "status" | "trigger" | "activation" | "engagement">;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isReactivation = sequence.status === "paused";
  const { blocking, warnings } = sequence.activation;
  const activeCount = sequence.engagement.enrollments.active;
  const triggerQuizId = sequence.trigger?.type === "quiz_completed" ? sequence.trigger.refId : null;

  function handleOpenChange(next: boolean) {
    if (isPending) return;
    if (next) setError(null);
    onOpenChange(next);
  }

  async function activate() {
    if (isPending || blocking.length > 0) return;
    setIsPending(true);
    setError(null);
    const result = await activateSequenceAction({ sequenceId: sequence.id });
    setIsPending(false);
    if (!result.success) {
      setError(describeSequenceError(result));
      // Les contrôles ont changé entre-temps (autre onglet, Étiquette supprimée) : on relit la page
      router.refresh();
      return;
    }
    onOpenChange(false);
    toast.success(isReactivation ? "Séquence réactivée" : "Séquence activée");
    for (const warning of result.data.warnings) toast.warning(warning);
    router.refresh();
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[calc(100dvh-2rem)] flex-col sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>{isReactivation ? "Réactiver la Séquence" : "Activer la Séquence"}</DialogTitle>
          <DialogDescription>{sequence.name}</DialogDescription>
        </DialogHeader>

        <div className="-mx-1 min-h-0 space-y-5 overflow-y-auto px-1">
          {blocking.length > 0 ? (
            <section aria-labelledby="activation-blocking" className="space-y-1">
              <h3 id="activation-blocking" className="font-medium text-sm">
                À corriger avant {isReactivation ? "la réactivation" : "l'activation"} ({formatNumber(blocking.length)})
              </h3>
              <ActivationIssues
                issues={blocking}
                tone="blocking"
                sequenceId={sequence.id}
                triggerQuizId={triggerQuizId}
                onNavigate={() => onOpenChange(false)}
              />
            </section>
          ) : (
            <p className="text-sm">Tout est prêt : chaque e-mail a un objet et un contenu, l'Expéditeur est complet.</p>
          )}

          {warnings.length > 0 ? (
            <section aria-labelledby="activation-warnings" className="space-y-1">
              <h3 id="activation-warnings" className="font-medium text-sm">
                À savoir
              </h3>
              <ActivationIssues
                issues={warnings}
                tone="warning"
                sequenceId={sequence.id}
                triggerQuizId={triggerQuizId}
                onNavigate={() => onOpenChange(false)}
              />
            </section>
          ) : null}

          <div className="space-y-2 rounded-md bg-muted px-4 py-3 text-sm">
            <p>{enrollmentRule(sequence.trigger)}</p>
            {isReactivation ? (
              <p className="text-muted-foreground">
                {activeCount > 0
                  ? `${formatNumber(activeCount)} ${plural(activeCount, "inscrit reprend", "inscrits reprennent")} là où ${plural(activeCount, "il en était", "ils en étaient")}, sans rafale : un e-mail en retard de plus de 7 jours est abandonné.`
                  : "Aucun inscrit en cours : la Séquence reprendra avec les prochains contacts."}
              </p>
            ) : (
              <p className="text-muted-foreground">
                Chaque e-mail ne part qu'aux contacts au consentement valide ; un contact n'entre qu'une seule fois.
              </p>
            )}
          </div>

          {error ? (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            className="cursor-pointer"
            disabled={isPending}
            onClick={() => handleOpenChange(false)}
          >
            Annuler
          </Button>
          <Button
            type="button"
            className="cursor-pointer"
            disabled={isPending || blocking.length > 0}
            onClick={() => void activate()}
          >
            {isPending ? <Spinner aria-label="Activation en cours" /> : <Play />}
            {isReactivation ? "Réactiver" : "Activer"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
