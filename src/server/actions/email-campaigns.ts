"use server";

import { after } from "next/server";

import { z } from "zod";

import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import { runAction } from "@/server/actions/run-action";
import {
  addContactsToCampaignSchema,
  campaignIdSchema,
  campaignMessageSchema,
  createCampaignFromSelectionSchema,
  createCampaignSchema,
  launchCampaignSchema,
  listCampaignMessagesSchema,
  previewRecipientsSchema,
  removeContactsFromCampaignSchema,
  renderPreviewSchema,
  updateCampaignSchema,
} from "@/server/schemas/email-campaigns";
import {
  addContactsToCampaign,
  type CampaignDetail,
  type CampaignMessageItem,
  type CampaignSummary,
  cancelCampaign,
  createCampaign,
  createCampaignFromSelection,
  deleteCampaign,
  duplicateCampaign,
  getCampaign,
  getSimulatedMessage,
  type LaunchResult,
  launchCampaign,
  listCampaignMessages,
  listCampaigns,
  previewRecipients,
  type RecipientPreview,
  relaunchDispatch,
  removeContactsFromCampaign,
  retryFailedMessages,
  updateCampaign,
} from "@/server/services/email-campaigns";
import { dispatchEmails } from "@/server/services/email-dispatch";
import { effectiveLimits, loadEmailSettingsRow } from "@/server/services/email-settings";
import {
  type RenderedPreview,
  renderCampaignPreview,
  sendTestEmail,
  type TestEmailResult,
} from "@/server/services/email-test";
import { getUsageSummary, type UsageSummary } from "@/server/services/email-usage";

const PATHS = ["/emails/campagnes"] as const;

/** Premier lot immédiatement après « Envoyer » ; si `after` est indisponible ou interrompu, le cron reprend (idempotence). */
function scheduleDispatch(workspaceId: string): void {
  const run = () =>
    dispatchEmails({ workspaceId }).catch((e: unknown) =>
      log("error", "email.dispatch.after_failed", { workspaceId, errorName: e instanceof Error ? e.name : "unknown" }),
    );
  try {
    after(run);
  } catch {
    void run();
  }
}

/** Tous les rôles. Sortie : `CampaignSummary[]` (statut, ciblage, décomptes, `progress` par statut de message, `hasFailures`). */
export async function listCampaignsAction(input?: unknown): Promise<Result<CampaignSummary[]>> {
  return runAction(input ?? {}, z.object({}), "read", async (ctx) => ok(await listCampaigns(ctx)));
}

/** Entrée : `{ campaignId }`. Sortie : `CampaignDetail` (contenu, ciblage, avancement, `resumesOn`, `isSimulated`) ; `NOT_FOUND` sinon. */
export async function getCampaignAction(input: unknown): Promise<Result<CampaignDetail>> {
  return runAction(input, campaignIdSchema, "read", async (ctx, data) => {
    const campaign = await getCampaign(ctx, data.campaignId);
    return campaign ? ok(campaign) : fail("NOT_FOUND");
  });
}

/** Entrée : `{ name? }` (défaut « Nouvelle campagne »). Rôle : admin ou éditeur. Sortie : `{ id }`. */
export async function createCampaignAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input ?? {}, createCampaignSchema, "write", (ctx, data) => createCampaign(ctx, data.name), PATHS);
}

/**
 * Entrée : `{ campaignId, name?, subject?, previewText?, content?, target? }` ; `target` = `{ mode: "segment", segmentId }`
 * | `{ mode: "tags", tagIds }` | `{ mode: "selection" }` | `{ mode: "all" }` | `null`. Brouillon seulement
 * (`VALIDATION` avec `details.reason = "not_draft"` sinon). Rôle : admin ou éditeur.
 */
export async function updateCampaignAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input, updateCampaignSchema, "write", (ctx, data) => updateCampaign(ctx, data), PATHS);
}

/** Entrée : `{ campaignId }`. Rôle : admin (droit `delete`). Une Campagne en cours d'envoi doit d'abord être annulée. */
export async function deleteCampaignAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input, campaignIdSchema, "delete", (ctx, data) => deleteCampaign(ctx, data.campaignId), PATHS);
}

/** Entrée : `{ campaignId }`. Rôle : admin ou éditeur. Nouveau brouillon (contenu et ciblage repris, hors sélection fixe). */
export async function duplicateCampaignAction(input: unknown): Promise<Result<{ id: string }>> {
  return runAction(input, campaignIdSchema, "write", (ctx, data) => duplicateCampaign(ctx, data.campaignId), PATHS);
}

/** Entrée : `{ campaignId, page? }`. Récapitulatif « N destinataires, M exclus et pourquoi » + liste paginée des exclus. */
export async function previewRecipientsAction(input: unknown): Promise<Result<RecipientPreview>> {
  return runAction(input, previewRecipientsSchema, "read", (ctx, data) => previewRecipients(ctx, data));
}

/** Entrée : `{ subject, previewText?, content, contactId? }` (contenu non enregistré). Même rendu que l'envoi. Rôle : admin ou éditeur. */
export async function renderCampaignPreviewAction(
  input: unknown,
): Promise<Result<RenderedPreview & { transport: { isSimulated: boolean } }>> {
  return runAction(input, renderPreviewSchema, "write", (ctx, data) => renderCampaignPreview(ctx, data));
}

/**
 * Entrée : `{ campaignId }`. Rôle : admin ou éditeur (lecture seule : `FORBIDDEN`). Destinataire = utilisateur connecté.
 * Sortie : `{ messageId, transport, recipientMasked, rendered }` (`rendered` renseigné en mode simulé). Expéditeur incomplet :
 * `VALIDATION` / `details.reason = "sender_incomplete"`. 10 tests par heure et par utilisateur.
 */
export async function sendTestEmailAction(input: unknown): Promise<Result<TestEmailResult>> {
  return runAction(input, campaignIdSchema, "write", (ctx, data) => sendTestEmail(ctx, data));
}

/** Entrée : `{ name?, scope }` (portée des actions groupées de la Liste). Rôle : admin ou éditeur. Sortie : `{ id, selectionCount }`. */
export async function createCampaignFromSelectionAction(
  input: unknown,
): Promise<Result<{ id: string; selectionCount: number }>> {
  return runAction(
    input,
    createCampaignFromSelectionSchema,
    "write",
    (ctx, data) => createCampaignFromSelection(ctx, data),
    PATHS,
  );
}

/** Entrée : `{ contactIds, campaignId? }` : brouillon existant (ciblage vide ou sélection) ou nouveau. N'envoie RIEN. Rôle : admin ou éditeur. */
export async function addContactsToCampaignAction(
  input: unknown,
): Promise<Result<{ id: string; selectionCount: number; created: boolean }>> {
  return runAction(input, addContactsToCampaignSchema, "write", (ctx, data) => addContactsToCampaign(ctx, data), PATHS);
}

/** Entrée : `{ campaignId, contactIds }`. Retire des contacts de la liste fixe d'un brouillon. Rôle : admin ou éditeur. */
export async function removeContactsFromCampaignAction(input: unknown): Promise<Result<{ selectionCount: number }>> {
  return runAction(
    input,
    removeContactsFromCampaignSchema,
    "write",
    (ctx, data) => removeContactsFromCampaign(ctx, data),
    PATHS,
  );
}

/**
 * Entrée : `{ campaignId, expectedRecipientCount }` (décompte vu dans la confirmation). Rôle : admin SEULEMENT (droit `send`).
 * Erreurs : `DUPLICATE` (déjà lancée), `VALIDATION` avec `details.reason` = `launch_blocked` (+ `details.issues`),
 * `count_changed` (+ `details.currentCount`), `no_recipients`, `no_target`, `segment_missing`. Lance le premier lot via `after()`.
 */
export async function launchCampaignAction(input: unknown): Promise<Result<LaunchResult>> {
  return runAction(
    input,
    launchCampaignSchema,
    "send",
    async (ctx, data) => {
      const result = await launchCampaign(ctx, data);
      if (result.success) scheduleDispatch(ctx.workspaceId);
      return result;
    },
    PATHS,
  );
}

/** Entrée : `{ campaignId }`. Rôle : admin (droit `send`). Annule les messages en attente ; ceux déjà partis aboutissent. */
export async function cancelCampaignAction(input: unknown): Promise<Result<{ cancelledMessages: number }>> {
  return runAction(input, campaignIdSchema, "send", (ctx, data) => cancelCampaign(ctx, data.campaignId), PATHS);
}

/** Entrée : `{ campaignId }`. Rôle : admin (droit `send`). Remet les échecs en file (les messages servis ne sont jamais renvoyés). */
export async function retryFailedMessagesAction(input: unknown): Promise<Result<{ requeued: number }>> {
  return runAction(
    input,
    campaignIdSchema,
    "send",
    async (ctx, data) => {
      const result = await retryFailedMessages(ctx, data.campaignId);
      if (result.success && result.data.requeued > 0) scheduleDispatch(ctx.workspaceId);
      return result;
    },
    PATHS,
  );
}

/**
 * Entrée : `{ campaignId }`. Rôle : admin (droit `send`). Relance le traitement des messages en attente d'une Campagne en
 * cours d'envoi, sans attendre la reprise automatique. Sortie : `{ pending }` (messages remis à l'échéance) ; le traitement
 * part juste après la réponse.
 */
export async function relaunchDispatchAction(input: unknown): Promise<Result<{ pending: number }>> {
  return runAction(
    input,
    campaignIdSchema,
    "send",
    async (ctx, data) => {
      const result = await relaunchDispatch(ctx, data.campaignId);
      if (result.success && result.data.pending > 0) scheduleDispatch(ctx.workspaceId);
      return result;
    },
    PATHS,
  );
}

/** Entrée : `{ campaignId, status?, page? }`. Messages de la Campagne (échecs, exclus avec motif, envoyés…). Tous les rôles. */
export async function listCampaignMessagesAction(
  input: unknown,
): Promise<
  Result<{ items: CampaignMessageItem[]; page: number; pageSize: number; total: number; totalPages: number }>
> {
  return runAction(input, listCampaignMessagesSchema, "read", (ctx, data) => listCampaignMessages(ctx, data));
}

/** Entrée : `{ campaignId, messageId }`. « Voir le message » simulé : `{ subject, html, text, headers }`. Tous les rôles. */
export async function getSimulatedMessageAction(
  input: unknown,
): Promise<Result<{ subject: string; html: string; text: string; headers: Record<string, string> }>> {
  return runAction(input, campaignMessageSchema, "read", (ctx, data) => getSimulatedMessage(ctx, data));
}

/** Entrée : aucune. Consommation des plafonds du jour et du mois (Paris) et jour de reprise si le plafond est atteint. */
export async function getUsageSummaryAction(input?: unknown): Promise<Result<UsageSummary>> {
  return runAction(input ?? {}, z.object({}), "read", async (ctx) => {
    const settings = await loadEmailSettingsRow(ctx.workspaceId);
    return ok(await getUsageSummary(ctx.workspaceId, effectiveLimits(settings)));
  });
}
