/**
 * Effets des événements Resend (ADR 008 §8), APPELÉS APRÈS vérification de la signature. Le workspace vient du message
 * trouvé (`provider_message_id`), jamais de la charge utile. L'événement (idempotence par `provider_event_id`) et son
 * effet réussissent ou échouent ensemble : la transaction est celle de l'appelant.
 */
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";

import type { EmailEventType } from "@/db/constants";
import { contacts, emailEvents, emailMessages, emailSettings, interactions } from "@/db/schema";
import { withdrawConsentInTx } from "@/server/services/consent";
import type { DbTransaction } from "@/server/services/contacts";
import { exitActiveEnrollmentsInTx } from "@/server/services/sequence-enrollment";

/** Charge utile retenue : le reste est ignoré (jamais d'adresse, d'objet ni de contenu conservés). */
export const resendEventSchema = z.object({
  type: z.string().min(1).max(100),
  created_at: z.string().max(100).optional(),
  data: z.object({
    email_id: z.string().min(1).max(200),
    bounce: z.object({ type: z.string().max(50) }).optional(),
    click: z.object({ link: z.string().max(2000) }).optional(),
  }),
});
export type ResendEvent = z.output<typeof resendEventSchema>;

const EVENT_TYPES: Record<string, EmailEventType> = {
  "email.delivered": "delivered",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.failed": "failed",
  "email.clicked": "clicked",
  "email.opened": "opened",
};

/**
 * Lien cliqué conservé à l'écriture : http(s) seulement, sans paramètres ni fragment (jetons, identifiants, adresse
 * du destinataire), sans caractère de contrôle, borné à 500 caractères. Tout le reste (javascript:, data:, illisible) : null.
 */
export function sanitizeClickLink(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const url = new URL(raw.trim());
    if (url.protocol !== "http:" && url.protocol !== "https:") return null;
    return `${url.origin}${url.pathname}`.slice(0, 500);
  } catch {
    return null;
  }
}

export type WebhookOutcome = "applied" | "duplicate" | "ignored";

export async function applyResendEvent(tx: DbTransaction, svixId: string, event: ResendEvent): Promise<WebhookOutcome> {
  const type = EVENT_TYPES[event.type];
  if (!type) return "ignored";

  const [message] = await tx
    .select({
      id: emailMessages.id,
      workspaceId: emailMessages.workspaceId,
      contactId: emailMessages.contactId,
      campaignId: emailMessages.campaignId,
      sequenceId: emailMessages.sequenceId,
      stepId: emailMessages.sequenceStepId,
    })
    .from(emailMessages)
    .where(eq(emailMessages.providerMessageId, event.data.email_id))
    .limit(1);
  if (!message) return "ignored";

  if (type === "opened") {
    const [settings] = await tx
      .select({ trackOpens: emailSettings.trackOpens })
      .from(emailSettings)
      .where(eq(emailSettings.workspaceId, message.workspaceId))
      .limit(1);
    if (!settings?.trackOpens) return "ignored";
  }

  const parsedDate = event.created_at ? new Date(event.created_at) : new Date();
  const occurredAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;
  const bounceType = event.data.bounce?.type ?? null;
  let data: Record<string, unknown> | null = null;
  if (type === "bounced") data = { bounceType };
  else if (type === "clicked") data = { link: sanitizeClickLink(event.data.click?.link) };

  const inserted = await tx
    .insert(emailEvents)
    .values({
      workspaceId: message.workspaceId,
      messageId: message.id,
      providerEventId: svixId,
      type,
      occurredAt,
      data,
    })
    .onConflictDoNothing({ target: emailEvents.providerEventId })
    .returning({ id: emailEvents.id });
  if (inserted.length === 0) return "duplicate";

  const where = and(eq(emailMessages.workspaceId, message.workspaceId), eq(emailMessages.id, message.id));
  // Message d'une Séquence : les Activités portent la Séquence et l'e-mail (ADR 009 §10)
  const sequenceOrigin = message.sequenceId ? { sequenceId: message.sequenceId, stepId: message.stepId } : {};
  // Un événement en désordre ne fait jamais reculer : rang sent < delivered < bounced < complained
  if (type === "delivered") {
    await tx
      .update(emailMessages)
      .set({
        deliveredAt: sql`coalesce(${emailMessages.deliveredAt}, ${occurredAt}::timestamptz)`,
        status: sql`case when ${emailMessages.status} = 'sent' then 'delivered' else ${emailMessages.status} end`,
      })
      .where(where);
  } else if (type === "bounced" && bounceType === "Permanent") {
    await tx
      .update(emailMessages)
      .set({
        bouncedAt: sql`coalesce(${emailMessages.bouncedAt}, ${occurredAt}::timestamptz)`,
        status: sql`case when ${emailMessages.status} in ('sent', 'delivered') then 'bounced' else ${emailMessages.status} end`,
      })
      .where(where);
    if (message.contactId) {
      const marked = await tx
        .update(contacts)
        .set({ unreachableAt: sql`now()` })
        .where(
          and(
            eq(contacts.workspaceId, message.workspaceId),
            eq(contacts.id, message.contactId),
            sql`${contacts.unreachableAt} is null`,
          ),
        )
        .returning({ id: contacts.id });
      if (marked.length > 0) {
        await tx.insert(interactions).values({
          workspaceId: message.workspaceId,
          contactId: message.contactId,
          type: "email_bounced",
          metadata: {
            campaignId: message.campaignId,
            messageId: message.id,
            bounceType: "Permanent",
            ...sequenceOrigin,
          },
          createdBy: null,
        });
        // Adresse injoignable : ses inscriptions actives sortent (ADR 009 §6)
        await exitActiveEnrollmentsInTx(tx, message.workspaceId, { contactId: message.contactId }, "unreachable");
      }
    }
  } else if (type === "complained") {
    await tx
      .update(emailMessages)
      .set({
        complainedAt: sql`coalesce(${emailMessages.complainedAt}, ${occurredAt}::timestamptz)`,
        status: sql`case when ${emailMessages.status} in ('sent', 'delivered', 'bounced') then 'complained' else ${emailMessages.status} end`,
      })
      .where(where);
    if (message.contactId) {
      await withdrawConsentInTx(tx, message.workspaceId, message.contactId, "complaint", {
        messageId: message.id,
        campaignId: message.campaignId,
        ...sequenceOrigin,
      });
    }
  } else if (type === "failed") {
    await tx
      .update(emailMessages)
      .set({
        failedAt: sql`coalesce(${emailMessages.failedAt}, ${occurredAt}::timestamptz)`,
        lastErrorCode: "provider_failed",
        status: sql`case when ${emailMessages.status} in ('sent', 'sending') then 'failed' else ${emailMessages.status} end`,
      })
      .where(where);
  } else if (type === "clicked") {
    // Premier clic du message seulement (verrou de ligne : deux clics simultanés n'écrivent qu'une Activité) :
    // un message par contact et par Campagne, donc une Activité `email_clicked` par contact et par Campagne
    const first = await tx
      .update(emailMessages)
      .set({ firstClickedAt: occurredAt })
      .where(and(where, sql`${emailMessages.firstClickedAt} is null`))
      .returning({ id: emailMessages.id });
    if (first.length > 0 && message.contactId) {
      await tx.insert(interactions).values({
        workspaceId: message.workspaceId,
        contactId: message.contactId,
        type: "email_clicked",
        metadata: { campaignId: message.campaignId, messageId: message.id, ...sequenceOrigin },
        createdBy: null,
      });
    }
  } else if (type === "opened") {
    await tx
      .update(emailMessages)
      .set({ firstOpenedAt: sql`coalesce(${emailMessages.firstOpenedAt}, ${occurredAt}::timestamptz)` })
      .where(where);
  }
  return "applied";
}
