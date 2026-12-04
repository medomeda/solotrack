"use server";

import { z } from "zod";

import { fail, ok, type Result } from "@/lib/result";
import { runAction } from "@/server/actions/run-action";
import {
  addStepSchema,
  createSequenceSchema,
  moveStepSchema,
  previewStepSchema,
  renameSequenceSchema,
  sequenceIdSchema,
  stepRefSchema,
  updateSequenceSettingsSchema,
  updateStepSchema,
} from "@/server/schemas/email-sequences";
import {
  activateSequence,
  addStep,
  createSequence,
  deleteSequence,
  deleteStep,
  getSequence,
  listSequences,
  moveStep,
  pauseSequence,
  renameSequence,
  type SequenceDetail,
  type SequenceSummary,
  updateSequenceSettings,
  updateStep,
} from "@/server/services/email-sequences";
import {
  type RenderedPreview,
  renderSequenceStepPreview,
  sendTestEmail,
  type TestEmailResult,
} from "@/server/services/email-test";

// Séquences (ADR 009, spec Phase 3 §13.4). Droits : consulter `read` ; rédiger `write` (admin, éditeur) ; activer,
// mettre en pause, réactiver `send` (admin) ; supprimer `delete` (admin). Codes d'erreur : `UNAUTHORIZED`, `FORBIDDEN`,
// `VALIDATION` (`details.reason` : `activation_blocked` + `details.issues`, `sequence_active`, `reorder_locked`,
// `sequence_limit`, `step_limit`, `content_invalid`, `not_active`, `rate_limited`, `sender_incomplete`, `limit_reached`),
// `NOT_FOUND` (inconnu OU d'un autre workspace : même réponse), `DUPLICATE` (`already_active`, `already_paused`),
// `INTERNAL`. Messages français : `describeSequenceError` (`src/lib/email-ui.ts`).

const PATHS = ["/emails/sequences", "/emails"] as const;

/** Tous les rôles. Sortie : `SequenceSummary[]`, de la plus récemment modifiée à la plus ancienne. */
export async function listSequencesAction(input?: unknown): Promise<Result<SequenceSummary[]>> {
  return runAction(input ?? {}, z.object({}), "read", async (ctx) => ok(await listSequences(ctx)));
}

/**
 * Entrée : `{ sequenceId }`. Tous les rôles. Sortie : `SequenceDetail` (e-mails non supprimés dans l'ordre, statistiques
 * par e-mail, décomptes d'inscriptions par statut et motif, `activation.blocking` / `activation.warnings`).
 */
export async function getSequenceAction(input: unknown): Promise<Result<SequenceDetail>> {
  return runAction(input, sequenceIdSchema, "read", async (ctx, data) => {
    const sequence = await getSequence(ctx, data.sequenceId);
    return sequence ? ok(sequence) : fail("NOT_FOUND");
  });
}

/**
 * Entrée : `{ name? }` (défaut « Nouvelle séquence »). Admin ou éditeur. Brouillon avec un premier e-mail vide, immédiat.
 * Sortie : `{ id, stepId }`. `VALIDATION` / `sequence_limit` au-delà de 50 Séquences.
 */
export async function createSequenceAction(input: unknown): Promise<Result<{ id: string; stepId: string }>> {
  return runAction(input ?? {}, createSequenceSchema, "write", (ctx, data) => createSequence(ctx, data.name), PATHS);
}

/** Entrée : `{ sequenceId, name }`. Admin ou éditeur. Permis dans tous les statuts (même active). */
export async function renameSequenceAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input, renameSequenceSchema, "write", (ctx, data) => renameSequence(ctx, data), PATHS);
}

/**
 * Entrée : `{ sequenceId, trigger?, sendHour? }` ; `trigger` = `{ type: "tag_added", tagId }` |
 * `{ type: "quiz_completed", quizId }` ; `sendHour` de 6 à 21 (heure de Paris). Admin ou éditeur ; brouillon ou pause
 * (`sequence_active` sinon). Étiquette ou quiz d'un autre workspace : `NOT_FOUND`.
 */
export async function updateSequenceSettingsAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(
    input,
    updateSequenceSettingsSchema,
    "write",
    (ctx, data) => updateSequenceSettings(ctx, data),
    PATHS,
  );
}

/**
 * Entrée : `{ sequenceId, afterStepId: uuid | null, delayDays? }` (`null` = en tête ; délai par défaut 2 jours).
 * Admin ou éditeur ; brouillon ou pause. `step_limit` au-delà de 20 e-mails. Sortie : `{ id }` du nouvel e-mail.
 */
export async function addSequenceStepAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input, addStepSchema, "write", (ctx, data) => addStep(ctx, data), PATHS);
}

/**
 * Entrée : `{ sequenceId, stepId, subject?, previewText?, content?, delayDays? }` (mêmes règles de contenu qu'une
 * Campagne). Admin ou éditeur ; brouillon ou pause (`sequence_active` sinon). Enregistrement automatique possible.
 */
export async function updateSequenceStepAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input, updateStepSchema, "write", (ctx, data) => updateStep(ctx, data), PATHS);
}

/** Entrée : `{ sequenceId, stepId, direction: "up" | "down" }`. Jamais activée seulement (`reorder_locked` sinon). */
export async function moveSequenceStepAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input, moveStepSchema, "write", (ctx, data) => moveStep(ctx, data), PATHS);
}

/**
 * Entrée : `{ sequenceId, stepId }`. Admin ou éditeur ; brouillon ou pause. Sortie : `{ id, cancelledMessages }`
 * (messages en file de cet e-mail annulés : il ne partira pas).
 */
export async function deleteSequenceStepAction(
  input: unknown,
): Promise<Result<{ id: string; cancelledMessages: number }>> {
  return runAction(input, stepRefSchema, "write", (ctx, data) => deleteStep(ctx, data), PATHS);
}

/**
 * Entrée : `{ sequenceId, stepId }`. Admin ou éditeur. E-mail de test de la version ENREGISTRÉE, à l'adresse de
 * l'utilisateur connecté (non bloqué par les emplacements à remplacer). Erreurs : `content_invalid`, `rate_limited`,
 * `sender_incomplete`, `limit_reached`, `NOT_FOUND`.
 */
export async function sendSequenceStepTestAction(input: unknown): Promise<Result<TestEmailResult>> {
  return runAction(input, stepRefSchema, "write", (ctx, data) =>
    sendTestEmail(ctx, { sequenceId: data.sequenceId, stepId: data.stepId }),
  );
}

/**
 * Entrée : `{ sequenceId, stepId, contactId? }`. Tous les rôles. Rendu de la version ENREGISTRÉE (aucune écriture) ;
 * pour un contenu non enregistré, `renderCampaignPreviewAction` fait le même rendu.
 */
export async function previewSequenceStepAction(input: unknown): Promise<Result<RenderedPreview>> {
  return runAction(input, previewStepSchema, "read", (ctx, data) => renderSequenceStepPreview(ctx, data));
}

/**
 * Entrée : `{ sequenceId }`. Admin seulement (droit `send`). Active un brouillon ou réactive une Séquence en pause.
 * Sortie : `{ id, warnings }` (avertissements non bloquants). Erreurs : `VALIDATION` / `activation_blocked` avec
 * `details.issues` (messages français) ; `DUPLICATE` / `already_active`.
 */
export async function activateSequenceAction(input: unknown): Promise<Result<{ id: string; warnings: string[] }>> {
  return runAction(input, sequenceIdSchema, "send", (ctx, data) => activateSequence(ctx, data.sequenceId), PATHS);
}

/** Entrée : `{ sequenceId }`. Admin seulement (droit `send`). `DUPLICATE` / `already_paused` ; `not_active` (brouillon). */
export async function pauseSequenceAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input, sequenceIdSchema, "send", (ctx, data) => pauseSequence(ctx, data.sequenceId), PATHS);
}

/**
 * Entrée : `{ sequenceId }`. Admin seulement (droit `delete`). Sortie : `{ id, activeEnrollments }` (inscrits en cours
 * qui ne recevront plus rien). E-mails, inscriptions et statistiques supprimés ; historique des contacts conservé.
 */
export async function deleteSequenceAction(input: unknown): Promise<Result<{ id: string; activeEnrollments: number }>> {
  return runAction(input, sequenceIdSchema, "delete", (ctx, data) => deleteSequence(ctx, data.sequenceId), PATHS);
}
