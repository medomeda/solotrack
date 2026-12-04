/**
 * E-mail de test et aperçu de l'éditeur (ADR 008 §13, spec §5). Même rendu que l'envoi réel (`renderCampaignEmail`).
 * Le test part TOUJOURS à l'adresse de l'utilisateur connecté (lue en base d'après la session, jamais de l'entrée) ;
 * objet « [TEST] », pied de page légal inclus, AUCUNE Activité, compté dans le plafond.
 */

import { and, eq, isNull } from "drizzle-orm";

import { contacts, emailCampaigns, emailMessages, emailSequenceSteps, user } from "@/db/schema";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import { maskEmail } from "@/lib/mask-email";
import { fail, ok, type Result } from "@/lib/result";
import { readEmailEnv } from "@/server/email/config";
import { brandLogoUrl, renderCampaignEmail } from "@/server/email/render";
import { type EmailTransport, getEmailTransport, getEmailTransportInfo } from "@/server/email/transport";
import { NIL_UUID, signUnsubscribeToken } from "@/server/email/unsubscribe-token";
import { type EmailContent, emailContentSchema, parseStoredEmailContent } from "@/server/schemas/email-content";
import { loadBrandSnapshot } from "@/server/services/email-campaigns";
import { completeSender, effectiveLimits, loadEmailSettingsRow } from "@/server/services/email-settings";
import { releaseCapacity, reserveCapacity } from "@/server/services/email-usage";
import { consumeRateLimit, EMAIL_TEST_WINDOW_MS, RATE_LIMITS, rateLimitKeys } from "@/server/services/rate-limit";
import type { WorkspaceContext } from "@/server/services/workspace-context";

import { randomUUID } from "node:crypto";

export type RenderedPreview = { subject: string; html: string; text: string };

export type TestEmailResult = {
  messageId: string;
  transport: "simulated" | "resend";
  /** Adresse masquée de l'utilisateur (« m***@exemple.fr »). */
  recipientMasked: string;
  /** Rendu complet, renvoyé SEULEMENT en transport simulé (affiché à l'écran) ; `null` sinon. */
  rendered: RenderedPreview | null;
};

async function brandFor(workspaceId: string) {
  const snapshot = await loadBrandSnapshot(db, workspaceId);
  return {
    displayName: snapshot.displayName,
    color: snapshot.color,
    logoUrl: brandLogoUrl(workspaceId, snapshot.logoUpdatedAt ? new Date(snapshot.logoUpdatedAt) : null),
  };
}

/** Parent du test : une Campagne, ou un e-mail ENREGISTRÉ d'une Séquence (ADR 009, spec §13.3). */
export type TestEmailParent = { campaignId: string } | { sequenceId: string; stepId: string };

async function loadTestSource(
  workspaceId: string,
  parent: TestEmailParent,
): Promise<{ subject: string; previewText: string | null; content: unknown } | null> {
  if ("campaignId" in parent) {
    const [campaign] = await db
      .select({
        subject: emailCampaigns.subject,
        previewText: emailCampaigns.previewText,
        content: emailCampaigns.content,
      })
      .from(emailCampaigns)
      .where(and(eq(emailCampaigns.workspaceId, workspaceId), eq(emailCampaigns.id, parent.campaignId)))
      .limit(1);
    return campaign ?? null;
  }
  const [step] = await db
    .select({
      subject: emailSequenceSteps.subject,
      previewText: emailSequenceSteps.previewText,
      content: emailSequenceSteps.content,
    })
    .from(emailSequenceSteps)
    .where(
      and(
        eq(emailSequenceSteps.workspaceId, workspaceId),
        eq(emailSequenceSteps.sequenceId, parent.sequenceId),
        eq(emailSequenceSteps.id, parent.stepId),
        isNull(emailSequenceSteps.deletedAt),
      ),
    )
    .limit(1);
  return step ?? null;
}

export async function sendTestEmail(
  ctx: WorkspaceContext,
  data: TestEmailParent,
  options: { transport?: EmailTransport; now?: () => Date } = {},
): Promise<Result<TestEmailResult>> {
  const now = options.now ?? (() => new Date());
  try {
    const allowed = await consumeRateLimit(
      rateLimitKeys.emailTest(ctx.userId),
      RATE_LIMITS.emailTest,
      EMAIL_TEST_WINDOW_MS,
    );
    if (!allowed) {
      return fail(
        "VALIDATION",
        { reason: "rate_limited" },
        "Trop d'e-mails de test envoyés : réessayez dans une heure.",
      );
    }
    const settings = await loadEmailSettingsRow(ctx.workspaceId);
    const sender = completeSender(settings);
    if (!sender) {
      return fail(
        "VALIDATION",
        { reason: "sender_incomplete" },
        "L'Expéditeur est incomplet : renseignez-le dans Paramètres > Expéditeur.",
      );
    }
    const campaign = await loadTestSource(ctx.workspaceId, data);
    if (!campaign) return fail("NOT_FOUND");
    const content = parseStoredEmailContent(campaign.content);
    if (!content || content.blocks.length === 0) {
      return fail("VALIDATION", { reason: "content_invalid" }, "Ajoutez du contenu valide avant d'envoyer un test.");
    }
    const [recipient] = await db
      .select({ email: user.email, name: user.name })
      .from(user)
      .where(eq(user.id, ctx.userId))
      .limit(1);
    if (!recipient) return fail("UNAUTHORIZED");

    const reservation = await reserveCapacity(ctx.workspaceId, 1, effectiveLimits(settings), now());
    if (reservation.granted === 0) {
      return fail(
        "VALIDATION",
        { reason: "limit_reached" },
        "Plafond d'envoi atteint pour aujourd'hui : réessayez demain.",
      );
    }

    const rendered = await renderCampaignEmail({
      content,
      subject: campaign.subject,
      previewText: campaign.previewText,
      contact: { firstName: recipient.name.trim().split(/\s+/)[0] ?? null },
      sender: { legalName: sender.legalName, legalAddress: sender.legalAddress },
      brand: await brandFor(ctx.workspaceId),
      unsubscribeToken: signUnsubscribeToken({
        workspaceId: ctx.workspaceId,
        contactId: NIL_UUID,
        messageId: NIL_UUID,
      }),
      consentSource: null,
      isTest: true,
    });
    const transport = options.transport ?? getEmailTransport();
    const outcome = await transport.sendOne(
      {
        from: `"${sender.senderName}" <${readEmailEnv().fromAddress}>`,
        to: recipient.email,
        replyTo: sender.replyToEmail,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
        headers: rendered.headers,
      },
      { idempotencyKey: `test:${randomUUID()}` },
    );
    if (outcome.status !== "accepted") {
      await releaseCapacity(ctx.workspaceId, 1, now());
      log("warn", "email.test.not_sent", { workspaceId: ctx.workspaceId, userId: ctx.userId, code: outcome.code });
      return fail("INTERNAL", undefined, "L'e-mail de test n'a pas pu être envoyé : réessayez dans un instant.");
    }
    const isSimulated = outcome.transport === "simulated";
    const parent =
      "campaignId" in data
        ? { campaignId: data.campaignId, dedupeKey: `test:${data.campaignId}:${randomUUID()}` }
        : {
            sequenceId: data.sequenceId,
            sequenceStepId: data.stepId,
            dedupeKey: `test:sequence:${data.stepId}:${randomUUID()}`,
          };
    const [message] = await db
      .insert(emailMessages)
      .values({
        workspaceId: ctx.workspaceId,
        ...parent,
        contactId: null,
        kind: "test",
        status: "sent",
        toEmail: recipient.email,
        transport: outcome.transport,
        providerMessageId: outcome.providerId,
        sentAt: now(),
        nextAttemptAt: null,
        rendered: isSimulated
          ? { subject: rendered.subject, html: rendered.html, text: rendered.text, headers: rendered.headers }
          : null,
      })
      .returning({ id: emailMessages.id });
    if (!message) return fail("INTERNAL");
    log("info", "email.test.sent", {
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      ...("campaignId" in data
        ? { campaignId: data.campaignId }
        : { sequenceId: data.sequenceId, stepId: data.stepId }),
    });
    return ok({
      messageId: message.id,
      transport: outcome.transport,
      recipientMasked: maskEmail(recipient.email),
      rendered: isSimulated ? { subject: rendered.subject, html: rendered.html, text: rendered.text } : null,
    });
  } catch (e) {
    log("error", "email.test.failed", {
      workspaceId: ctx.workspaceId,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return fail("INTERNAL");
  }
}

/**
 * Rendu d'aperçu commun (éditeur de Campagne, aperçu d'un Modèle) : même rendu que l'envoi, Profil de marque et
 * pied de page légal de l'Expéditeur (valeurs indicatives s'il est incomplet), jeton de désinscription de test
 * (inopérant). LECTURE SEULE : aucune écriture en base, aucun compteur de plafond. `content` doit être déjà validé.
 */
export async function renderPreviewEmail(
  ctx: WorkspaceContext,
  data: {
    subject: string;
    previewText: string | null;
    content: EmailContent;
    contact: { firstName: string | null } | null;
  },
): Promise<RenderedPreview> {
  const settings = await loadEmailSettingsRow(ctx.workspaceId);
  const rendered = await renderCampaignEmail({
    content: data.content,
    subject: data.subject,
    previewText: data.previewText,
    contact: data.contact,
    sender: {
      legalName: settings.legalName ?? "Raison sociale à renseigner",
      legalAddress: settings.legalAddress ?? "Adresse à renseigner",
    },
    brand: await brandFor(ctx.workspaceId),
    unsubscribeToken: signUnsubscribeToken({
      workspaceId: ctx.workspaceId,
      contactId: NIL_UUID,
      messageId: NIL_UUID,
    }),
    consentSource: null,
    isTest: false,
  });
  return { subject: rendered.subject, html: rendered.html, text: rendered.text };
}

/**
 * Aperçu de l'éditeur : contenu NON enregistré, contact réel du workspace ou fictif. Passe par le même rendu que l'envoi ;
 * le lien de désinscription de l'aperçu est un jeton de test (inopérant).
 */
export async function renderCampaignPreview(
  ctx: WorkspaceContext,
  data: { subject: string; previewText: string | null; content: EmailContent; contactId: string | null },
): Promise<Result<RenderedPreview & { transport: ReturnType<typeof getEmailTransportInfo> }>> {
  try {
    const parsed = emailContentSchema.safeParse(data.content);
    if (!parsed.success) return fail("VALIDATION");
    let contact: { firstName: string | null } | null = null;
    if (data.contactId) {
      const [row] = await db
        .select({ firstName: contacts.firstName })
        .from(contacts)
        .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, data.contactId)))
        .limit(1);
      if (!row) return fail("NOT_FOUND");
      contact = row;
    }
    const rendered = await renderPreviewEmail(ctx, {
      subject: data.subject,
      previewText: data.previewText,
      content: parsed.data,
      contact,
    });
    return ok({ ...rendered, transport: getEmailTransportInfo() });
  } catch (e) {
    log("error", "email.preview.failed", {
      workspaceId: ctx.workspaceId,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return fail("INTERNAL");
  }
}

/**
 * Aperçu d'un e-mail ENREGISTRÉ de Séquence (lecture seule, aucun compteur) : contact réel du workspace ou prénom
 * d'exemple. `NOT_FOUND` si l'e-mail ou le contact n'existe pas dans le workspace ; `content_invalid` si illisible.
 */
export async function renderSequenceStepPreview(
  ctx: WorkspaceContext,
  data: { sequenceId: string; stepId: string; contactId: string | null },
): Promise<Result<RenderedPreview>> {
  try {
    const step = await loadTestSource(ctx.workspaceId, { sequenceId: data.sequenceId, stepId: data.stepId });
    if (!step) return fail("NOT_FOUND");
    const content = parseStoredEmailContent(step.content);
    if (!content) return fail("VALIDATION", { reason: "content_invalid" }, "Le contenu de cet e-mail est illisible.");
    let contact: { firstName: string | null } | null = { firstName: "Awa" };
    if (data.contactId) {
      const [row] = await db
        .select({ firstName: contacts.firstName })
        .from(contacts)
        .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, data.contactId)))
        .limit(1);
      if (!row) return fail("NOT_FOUND");
      contact = row;
    }
    return ok(
      await renderPreviewEmail(ctx, { subject: step.subject, previewText: step.previewText, content, contact }),
    );
  } catch (e) {
    log("error", "email.sequence.preview_failed", {
      workspaceId: ctx.workspaceId,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return fail("INTERNAL");
  }
}
