/**
 * Désinscription par jeton signé (ADR 008 §11). Réponse UNIFORME : jeton falsifié, tronqué, d'un autre format ou d'un
 * contact supprimé = même issue `invalid` (aucune information sur l'existence). Effets idempotents (transaction unique) ;
 * chaque requête filtre quand même `workspace_id` et `id` en plus de la signature.
 */
import { and, eq } from "drizzle-orm";

import { contacts, emailSettings } from "@/db/schema";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import { maskEmail } from "@/lib/mask-email";
import { isTestToken, verifyUnsubscribeToken } from "@/server/email/unsubscribe-token";
import { resubscribeInTx, withdrawConsentInTx } from "@/server/services/consent";

export type TokenDescription =
  | { valid: false }
  | {
      valid: true;
      /** E-mail de test : aucune désinscription n'est enregistrée. */
      isTest: boolean;
      /** « m***@exemple.fr » ; `null` pour un test. */
      maskedEmail: string | null;
      senderName: string | null;
      isUnsubscribed: boolean;
      /** Faux après une plainte : seul un nouveau consentement explicite réabonne. */
      canResubscribe: boolean;
    };

export async function describeToken(token: string): Promise<TokenDescription> {
  const payload = verifyUnsubscribeToken(token);
  if (!payload) return { valid: false };
  const [settings] = await db
    .select({ senderName: emailSettings.senderName })
    .from(emailSettings)
    .where(eq(emailSettings.workspaceId, payload.workspaceId))
    .limit(1);
  if (isTestToken(payload)) {
    return {
      valid: true,
      isTest: true,
      maskedEmail: null,
      senderName: settings?.senderName ?? null,
      isUnsubscribed: false,
      canResubscribe: false,
    };
  }
  const [contact] = await db
    .select({ email: contacts.email, status: contacts.consentStatus, reason: contacts.consentWithdrawnReason })
    .from(contacts)
    .where(and(eq(contacts.workspaceId, payload.workspaceId), eq(contacts.id, payload.contactId)))
    .limit(1);
  if (!contact) return { valid: false };
  return {
    valid: true,
    isTest: false,
    maskedEmail: maskEmail(contact.email),
    senderName: settings?.senderName ?? null,
    isUnsubscribed: contact.status === "withdrawn",
    canResubscribe: contact.status === "withdrawn" && contact.reason !== "complaint",
  };
}

export type UnsubscribeOutcome = "invalid" | "test" | "unsubscribed" | "already_unsubscribed";

/** `reason` : `link` (page, deuxième temps) ou `one_click` (POST de la messagerie, RFC 8058). */
export async function unsubscribeByToken(token: string, reason: "link" | "one_click"): Promise<UnsubscribeOutcome> {
  const payload = verifyUnsubscribeToken(token);
  if (!payload) return "invalid";
  if (isTestToken(payload)) return "test";
  try {
    return await db.transaction(async (tx) => {
      const [contact] = await tx
        .select({ id: contacts.id })
        .from(contacts)
        .where(and(eq(contacts.workspaceId, payload.workspaceId), eq(contacts.id, payload.contactId)))
        .limit(1);
      if (!contact) return "invalid";
      const result = await withdrawConsentInTx(tx, payload.workspaceId, payload.contactId, reason, {
        messageId: payload.messageId,
      });
      return result.changed ? "unsubscribed" : "already_unsubscribed";
    });
  } catch (e) {
    log("error", "email.unsubscribe_failed", { errorName: e instanceof Error ? e.name : "unknown" });
    throw e;
  }
}

export type ResubscribeTokenOutcome = "invalid" | "test" | "resubscribed" | "unchanged" | "refused_complaint";

export async function resubscribeByToken(token: string): Promise<ResubscribeTokenOutcome> {
  const payload = verifyUnsubscribeToken(token);
  if (!payload) return "invalid";
  if (isTestToken(payload)) return "test";
  const outcome = await db.transaction((tx) => resubscribeInTx(tx, payload.workspaceId, payload.contactId));
  return outcome === "not_found" ? "invalid" : outcome;
}
