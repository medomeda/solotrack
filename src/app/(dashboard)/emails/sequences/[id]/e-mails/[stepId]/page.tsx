import { notFound, redirect } from "next/navigation";

import type { Metadata } from "next";
import { z } from "zod";

import { getBrandProfile } from "@/server/services/brand-profile";
import { getSequence } from "@/server/services/email-sequences";
import { getEmailSettings } from "@/server/services/email-settings";
import { can } from "@/server/services/permissions";
import { getWorkspaceContext } from "@/server/services/workspace-context";

import { SequenceStepEditor } from "./_components/sequence-step-editor";

export const metadata: Metadata = { title: "E-mail de Séquence" };

type PageProps = {
  params: Promise<{ id: string; stepId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

/** Éditeur d'un e-mail de Séquence (spec Phase 3 §13.6) : réutilise l'éditeur de blocs des Campagnes. */
export default async function Page({ params, searchParams }: PageProps) {
  const ctx = await getWorkspaceContext();
  if (!ctx) redirect("/connexion");

  const { id, stepId } = await params;
  if (!z.uuid().safeParse(id).success || !z.uuid().safeParse(stepId).success) notFound();
  // Séquence ou e-mail d'un autre workspace (ou supprimé) : même réponse qu'une page inexistante
  const sequence = await getSequence(ctx, id);
  if (!sequence) notFound();
  const index = sequence.steps.findIndex((step) => step.id === stepId);
  const step = sequence.steps[index];
  if (!step) notFound();

  const [settings, brand] = await Promise.all([getEmailSettings(ctx), getBrandProfile(ctx)]);
  const field = (await searchParams).champ;

  return (
    <SequenceStepEditor
      key={`${step.id}-${sequence.status}`}
      sequence={{
        id: sequence.id,
        name: sequence.name,
        status: sequence.status,
        pausedReason: sequence.pausedReason,
        sendHour: sequence.sendHour,
      }}
      step={step}
      index={index}
      isEditable={sequence.isEditable}
      canWrite={can(ctx.role, "write")}
      senderComplete={settings.isComplete}
      isSimulated={settings.transport.isSimulated}
      hasLogo={brand.logoUrl !== null}
      initialField={typeof field === "string" ? field : null}
    />
  );
}
