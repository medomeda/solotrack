/**
 * Rendu d'un e-mail de Campagne (ADR 008 §13) : HTML (React Email) + texte, objet, en-têtes de désinscription.
 * L'aperçu de l'éditeur, l'e-mail de test et l'envoi passent TOUS par `renderCampaignEmail`.
 */
import { render } from "@react-email/components";

import { cleanPunctuation, resolveFirstName, resolveSubject } from "@/lib/email-variables";
import { appBaseUrl } from "@/server/email/config";
import { CampaignEmail } from "@/server/email/templates/CampaignEmail";
import { type EmailBlock, type EmailContent, type EmailSpan, safeHttpUrl } from "@/server/schemas/email-content";

export type RenderParams = {
  content: EmailContent;
  subject: string;
  previewText: string | null;
  /** Contact destinataire ; `null` = aperçu ou test sans contact (valeur de remplacement). */
  contact: { firstName: string | null } | null;
  sender: { legalName: string; legalAddress: string };
  brand: { displayName: string; color: string; logoUrl: string | null };
  /** Jeton signé (jamais d'adresse) : construit les deux URL de désinscription. */
  unsubscribeToken: string;
  /** Source du consentement (« Quiz : Talent »…), pour la raison de la réception. */
  consentSource: string | null;
  isTest: boolean;
  tracksClicks?: boolean;
};

export type RenderedEmail = { subject: string; html: string; text: string; headers: Record<string, string> };

export function unsubscribePageUrl(token: string, base = appBaseUrl()): string {
  return `${base}/desinscription/${encodeURIComponent(token)}`;
}
export function unsubscribeOneClickUrl(token: string, base = appBaseUrl()): string {
  return `${base}/api/public/email/unsubscribe/${encodeURIComponent(token)}`;
}
export function brandLogoUrl(
  workspaceId: string,
  logoUpdatedAt: Date | number | null,
  base = appBaseUrl(),
): string | null {
  if (logoUpdatedAt === null) return null;
  const version = logoUpdatedAt instanceof Date ? logoUpdatedAt.getTime() : logoUpdatedAt;
  return `${base}/api/public/brand/${workspaceId}/logo?v=${version}`;
}

export function receptionReasonOf(consentSource: string | null): string {
  return consentSource
    ? `Vous recevez cet e-mail car vous avez accepté de recevoir nos messages (${consentSource}).`
    : "Vous recevez cet e-mail car vous avez accepté de recevoir nos messages.";
}

function spansToText(spans: EmailSpan[], firstName: string | null, fallback: string): string {
  return spans
    .map((span) => {
      if ("variable" in span) return resolveFirstName(firstName, fallback);
      const href = span.href ? safeHttpUrl(span.href) : null;
      return href && href !== span.text ? `${span.text} (${href})` : span.text;
    })
    .join("");
}

function blockToText(block: EmailBlock, firstName: string | null, fallback: string, logoName: string | null): string[] {
  switch (block.type) {
    case "heading":
      return [block.text.toUpperCase()];
    case "text":
      return block.items.map((item) =>
        item.kind === "paragraph"
          ? cleanPunctuation(spansToText(item.spans, firstName, fallback))
          : item.items.map((spans) => `- ${cleanPunctuation(spansToText(spans, firstName, fallback))}`).join("\n"),
      );
    case "button": {
      const href = safeHttpUrl(block.url);
      return href ? [`${block.label} : ${href}`] : [];
    }
    case "divider":
      return ["----------"];
    case "logo":
      return logoName ? [logoName] : [];
  }
}

export async function renderCampaignEmail(params: RenderParams): Promise<RenderedEmail> {
  const firstName = params.contact?.firstName ?? null;
  const fallback = params.content.firstNameFallback;
  const subject = resolveSubject(params.subject, firstName, fallback);
  const finalSubject = params.isTest ? `[TEST] ${subject}` : subject;
  const pageUrl = unsubscribePageUrl(params.unsubscribeToken);
  const reason = receptionReasonOf(params.consentSource);

  const html = await render(
    CampaignEmail({
      content: params.content,
      previewText: params.previewText,
      firstName,
      brand: params.brand,
      legal: { name: params.sender.legalName, address: params.sender.legalAddress },
      receptionReason: reason,
      unsubscribeUrl: pageUrl,
      isTest: params.isTest,
      tracksClicks: params.tracksClicks ?? true,
    }),
  );

  const logoName = params.brand.logoUrl ? params.brand.displayName : null;
  const body = params.content.blocks.flatMap((block) => blockToText(block, firstName, fallback, logoName));
  const text = [
    ...(params.isTest ? ["E-mail de test : aucune désinscription n'est enregistrée.", ""] : []),
    params.brand.displayName,
    "",
    body.join("\n\n"),
    "",
    "--",
    reason,
    `${params.sender.legalName}, ${params.sender.legalAddress}`,
    `Me désinscrire : ${pageUrl}`,
  ].join("\n");

  return {
    subject: finalSubject,
    html,
    text,
    headers: {
      "List-Unsubscribe": `<${unsubscribeOneClickUrl(params.unsubscribeToken)}>`,
      "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
    },
  };
}
