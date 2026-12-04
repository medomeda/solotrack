import Link from "next/link";
import { notFound, redirect } from "next/navigation";

import { CircleAlert, Lock, Pause } from "lucide-react";
import type { Metadata } from "next";
import { z } from "zod";

import { quizDisplayTitle } from "@/app/(dashboard)/lead-magnets/_components/quiz-list-helpers";
import { SimulatedBanner } from "@/components/emails/simulated-banner";
import { Panel } from "@/components/panel";
import { formatNumber, plural } from "@/lib/email-ui";
import { getSequence } from "@/server/services/email-sequences";
import { getEmailSettings } from "@/server/services/email-settings";
import { can } from "@/server/services/permissions";
import { listQuizzes } from "@/server/services/quizzes";
import { listTagOptions } from "@/server/services/workspace-catalog";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { ActivationIssues } from "./_components/activation-issues";
import { EnrollmentSummary } from "./_components/enrollment-summary";
import { SequenceFlow } from "./_components/sequence-flow";
import { SequenceHeader } from "./_components/sequence-header";

export const metadata: Metadata = { title: "Séquence" };

/**
 * Parcours d'une Séquence (épic 3.1, spec Phase 3 §13.6) : en-tête et actions, bandeaux d'état, déclencheur, e-mails et
 * attentes avec leurs statistiques, inscriptions. Consultation pour tous les rôles ; rédaction éditeur et admin ;
 * activation, pause et suppression admin.
 */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) notFound();
  // Séquence d'un autre workspace : même réponse qu'une Séquence inexistante
  const sequence = await getSequence(ctx, id);
  if (!sequence) notFound();

  const canWrite = can(ctx.role, "write");
  const canSend = can(ctx.role, "send");
  const canDelete = can(ctx.role, "delete");
  const [settings, tags, quizzes] = await Promise.all([
    getEmailSettings(ctx),
    canWrite ? listTagOptions(ctx) : Promise.resolve([]),
    canWrite ? listQuizzes(ctx, "active") : Promise.resolve([]),
  ]);
  const quizChoices = quizzes.map((quiz) => ({
    id: quiz.id,
    title: quizDisplayTitle(quiz.title),
    isPublished: quiz.status === "published",
  }));
  const triggerQuizId = sequence.trigger?.type === "quiz_completed" ? sequence.trigger.refId : null;
  const { blocking } = sequence.activation;
  const activeCount = sequence.engagement.enrollments.active;

  return (
    <div className="space-y-8">
      <SequenceHeader sequence={sequence} canWrite={canWrite} canSend={canSend} canDelete={canDelete} />

      <div className="space-y-3">
        {!canWrite ? (
          <p className="flex items-center gap-2 rounded-md bg-muted px-4 py-3 text-sm">
            <Lock className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
            Vous consultez cette Séquence en lecture seule.
          </p>
        ) : null}
        {sequence.status === "paused" && sequence.pausedReason === "trigger_deleted" ? (
          <p
            role="status"
            className="flex items-start gap-2 rounded-md bg-warning-subtle px-4 py-3 text-sm text-warning"
          >
            <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            <span>
              {sequence.trigger?.type === "quiz_completed"
                ? "Le quiz du déclencheur a été supprimé : la Séquence a été mise en pause."
                : "L'Étiquette du déclencheur a été supprimée : la Séquence a été mise en pause."}{" "}
              {canWrite ? "Choisissez un autre déclencheur puis réactivez-la." : null}
              {activeCount > 0
                ? ` ${formatNumber(activeCount)} ${plural(activeCount, "inscrit attend", "inscrits attendent")} la reprise.`
                : null}
            </span>
          </p>
        ) : null}
        {sequence.status === "paused" && sequence.pausedReason === "manual" ? (
          <p role="status" className="flex items-start gap-2 rounded-md bg-info-subtle px-4 py-3 text-info text-sm">
            <Pause className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            <span>
              Séquence en pause : personne n'est inscrit et aucun e-mail ne part.
              {canWrite ? " Vous pouvez la modifier ; " : " "}
              les inscrits reprendront là où ils en étaient à la réactivation, sans rafale.
            </span>
          </p>
        ) : null}
        {sequence.status === "active" && canWrite ? (
          <p className="flex items-start gap-2 rounded-md bg-muted px-4 py-3 text-sm">
            <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" strokeWidth={1.75} aria-hidden />
            <span>
              Séquence active : mettez-la en pause pour la modifier. Seul son nom peut changer pendant qu'elle tourne.
            </span>
          </p>
        ) : null}
        {settings.transport.isSimulated ? <SimulatedBanner /> : null}
        {!settings.isComplete && canWrite ? (
          <p
            role="status"
            className="flex items-start gap-2 rounded-md bg-warning-subtle px-4 py-3 text-sm text-warning"
          >
            <CircleAlert className="mt-0.5 size-4 shrink-0" strokeWidth={1.75} aria-hidden />
            <span>
              L'Expéditeur est incomplet : aucun e-mail, même de test, ne peut partir.{" "}
              <Link href="/parametres/expediteur" className="cursor-pointer underline underline-offset-4">
                Compléter Paramètres &gt; Expéditeur
              </Link>
            </span>
          </p>
        ) : null}
      </div>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <section aria-labelledby="sequence-flow-title" className="min-w-0 space-y-4">
          <h2 id="sequence-flow-title" className="font-semibold text-base">
            Parcours
          </h2>
          <SequenceFlow
            sequence={sequence}
            tags={tags}
            quizzes={quizChoices}
            canWrite={canWrite}
            senderComplete={settings.isComplete}
          />
        </section>

        <div className="min-w-0 space-y-10">
          {canWrite && sequence.status !== "active" && blocking.length > 0 ? (
            <Panel
              title={sequence.status === "paused" ? "Avant la réactivation" : "Avant l'activation"}
              description={`${formatNumber(blocking.length)} ${plural(blocking.length, "point à corriger", "points à corriger")}`}
            >
              <ActivationIssues
                issues={blocking}
                tone="blocking"
                sequenceId={sequence.id}
                triggerQuizId={triggerQuizId}
              />
            </Panel>
          ) : null}
          <Panel title="Inscriptions" description="Contacts entrés dans la Séquence">
            <EnrollmentSummary counts={sequence.engagement.enrollments} />
          </Panel>
        </div>
      </div>
    </div>
  );
}
