"use server";

import { z } from "zod";

import { ok, type Result } from "@/lib/result";
import { runAction } from "@/server/actions/run-action";
import { updateEmailSettingsSchema } from "@/server/schemas/email-settings";
import {
  confirmQuizConsentReview,
  type EmailSettingsView,
  getEmailSettings,
  updateEmailSettings,
} from "@/server/services/email-settings";

const PATHS = ["/parametres/expediteur", "/emails"] as const;

/** Entrée : aucune. Tous les rôles. Sortie : `EmailSettingsView` (réglages, plafonds effectifs, `isComplete`, `missingFields`, mode de transport). */
export async function getEmailSettingsAction(input?: unknown): Promise<Result<EmailSettingsView>> {
  return runAction(input ?? {}, z.object({}), "read", async (ctx) => ok(await getEmailSettings(ctx)));
}

/**
 * Entrée : `{ senderName, replyToEmail, legalName, legalAddress, dailyLimit, monthlyLimit, trackOpens }`
 * (champs texte `null` ou vides = non renseignés). Rôle : admin. Plafonds bornés par la plateforme (`VALIDATION`).
 */
export async function updateEmailSettingsAction(input: unknown): Promise<Result<EmailSettingsView>> {
  return runAction(input, updateEmailSettingsSchema, "configure", (ctx, data) => updateEmailSettings(ctx, data), PATHS);
}

/** Entrée : aucune. « J'ai revu le texte de consentement de mes quiz » : pose `quizConsentReviewedAt = maintenant`. Rôle : admin. */
export async function confirmQuizConsentReviewAction(input?: unknown): Promise<Result<EmailSettingsView>> {
  return runAction(input ?? {}, z.object({}), "configure", (ctx) => confirmQuizConsentReview(ctx), PATHS);
}
