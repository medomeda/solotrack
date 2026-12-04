// Fixtures des tests des Séquences (ADR 009) : Séquence prête et activée, lectures d'inscriptions et de messages.
import { and, asc, eq, sql } from "drizzle-orm";

import { emailMessages, emailSequenceEnrollments, emailSequenceSteps, emailSettings, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import type { EmailContent } from "@/server/schemas/email-content";
import type { SequenceTriggerInput } from "@/server/schemas/email-sequences";
import {
  activateSequence,
  addStep,
  createSequence,
  updateSequenceSettings,
  updateStep,
} from "@/server/services/email-sequences";
import { SAMPLE_CONTENT } from "@/test/email-fixtures";
import type { TestWorkspace } from "@/test/helpers";
import { uniqueSuffix } from "@/test/helpers";

export const DAY_MS = 86_400_000;

export function contentWithHeading(text: string): EmailContent {
  return { ...SAMPLE_CONTENT, blocks: [{ id: "h", type: "heading", text }, ...SAMPLE_CONTENT.blocks.slice(1)] };
}

/** Séquence en brouillon : déclencheur, heure, e-mails (délais en jours) avec un contenu valide. */
export async function createDraftSequence(
  ws: TestWorkspace,
  opts: { trigger?: SequenceTriggerInput; delays?: number[]; sendHour?: number; name?: string } = {},
): Promise<{ sequenceId: string; stepIds: string[] }> {
  const ctx = ws.ctx();
  const created = await createSequence(ctx, opts.name ?? `Bienvenue ${uniqueSuffix()}`);
  if (!created.success) throw new Error(`séquence non créée : ${created.error}`);
  const sequenceId = created.data.id;
  const settings = await updateSequenceSettings(ctx, {
    sequenceId,
    trigger: opts.trigger ?? { type: "tag_added", tagId: ws.tagIds[0] as string },
    ...(opts.sendHour ? { sendHour: opts.sendHour } : {}),
  });
  if (!settings.success) throw new Error(`réglages : ${settings.error}`);
  const delays = opts.delays ?? [0, 2, 3];
  const stepIds = [created.data.stepId];
  for (let i = 1; i < delays.length; i += 1) {
    const added = await addStep(ctx, { sequenceId, afterStepId: stepIds[i - 1] ?? null, delayDays: delays[i] ?? 0 });
    if (!added.success) throw new Error(`e-mail non ajouté : ${added.error}`);
    stepIds.push(added.data.id);
  }
  for (const [i, stepId] of stepIds.entries()) {
    const updated = await updateStep(ctx, {
      sequenceId,
      stepId,
      subject: `E-mail ${i + 1} pour {{prenom}}`,
      content: contentWithHeading(`Contenu ${i + 1}`),
      delayDays: delays[i] ?? 0,
    });
    if (!updated.success) throw new Error(`e-mail non modifié : ${updated.error}`);
  }
  return { sequenceId, stepIds };
}

/** Séquence activée (l'Expéditeur doit être complet : `setupSender`). */
export async function createActiveSequence(
  ws: TestWorkspace,
  opts: Parameters<typeof createDraftSequence>[1] = {},
): Promise<{ sequenceId: string; stepIds: string[] }> {
  const draft = await createDraftSequence(ws, opts);
  const activated = await activateSequence(ws.ctx(), draft.sequenceId);
  if (!activated.success) throw new Error(`activation : ${JSON.stringify(activated)}`);
  return draft;
}

/** Texte de consentement des quiz confirmé (horloge de la base, une heure avant : la version publiée ensuite est ouverte). */
export async function reviewQuizConsent(ws: Pick<TestWorkspace, "workspaceId">): Promise<void> {
  await db
    .update(emailSettings)
    .set({ quizConsentReviewedAt: sql`now() - interval '1 hour'` })
    .where(eq(emailSettings.workspaceId, ws.workspaceId));
}

export const enrollmentsOf = (sequenceId: string) =>
  db
    .select()
    .from(emailSequenceEnrollments)
    .where(eq(emailSequenceEnrollments.sequenceId, sequenceId))
    .orderBy(asc(emailSequenceEnrollments.enrolledAt));

export const sequenceMessagesOf = (sequenceId: string) =>
  db
    .select()
    .from(emailMessages)
    .where(and(eq(emailMessages.sequenceId, sequenceId), eq(emailMessages.kind, "sequence")))
    .orderBy(asc(emailMessages.createdAt));

export const activitiesOfType = (workspaceId: string, type: string) =>
  db
    .select()
    .from(interactions)
    .where(and(eq(interactions.workspaceId, workspaceId), eq(interactions.type, type)));

export const stepsOf = (sequenceId: string) =>
  db
    .select()
    .from(emailSequenceSteps)
    .where(eq(emailSequenceSteps.sequenceId, sequenceId))
    .orderBy(asc(emailSequenceSteps.position));

/** Échéance attendue en JS (contrôle croisé de `dueAtSql`) : jour de Paris de `anchor` + `days`, à `hour` h de Paris. */
export function expectedDue(anchor: Date, days: number, hour: number): Date {
  if (days === 0) return anchor;
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(anchor);
  const [y, m, d] = parts.split("-").map(Number) as [number, number, number];
  // Heure de Paris -> UTC : on essaie les deux décalages possibles (+1 h hiver, +2 h été)
  for (const offset of [1, 2]) {
    const candidate = new Date(Date.UTC(y, m - 1, d + days, hour - offset));
    const local = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hour12: false }).format(
      candidate,
    );
    if (Number(local) === hour) return candidate;
  }
  throw new Error("heure de Paris introuvable");
}
