// Fixtures des tests d'envoi d'e-mails (Phase 3) : faux transport, Expéditeur, contacts consentants, Campagnes.
import { eq } from "drizzle-orm";

import { contacts, emailSettings, segments } from "@/db/schema";
import { db } from "@/lib/db";
import type { EmailTransport, OutgoingEmail, SendOptions, SendOutcome } from "@/server/email/transport";
import type { EmailContent } from "@/server/schemas/email-content";
import { createCampaign, launchCampaign, previewRecipients, updateCampaign } from "@/server/services/email-campaigns";
import type { TestWorkspace } from "@/test/helpers";
import { uniqueSuffix } from "@/test/helpers";

export type TransportCall = { kind: "batch" | "one"; emails: OutgoingEmail[]; key: string };
export type Responder = (call: TransportCall, index: number) => SendOutcome[] | Promise<SendOutcome[]>;

/** Faux transport : enregistre chaque appel, répond « accepté » par défaut ; AUCUN réseau. */
export class FakeTransport implements EmailTransport {
  readonly kind = "resend" as const;
  readonly paceMs = 0;
  readonly calls: TransportCall[] = [];
  private counter = 0;

  constructor(private readonly responder?: Responder) {}

  accept(): SendOutcome {
    this.counter += 1;
    return { status: "accepted", providerId: `re_${uniqueSuffix()}_${this.counter}`, transport: "resend" };
  }

  private async answer(call: TransportCall): Promise<SendOutcome[]> {
    const index = this.calls.length;
    this.calls.push(call);
    return this.responder ? this.responder(call, index) : call.emails.map(() => this.accept());
  }

  sendBatch(emails: OutgoingEmail[], options: SendOptions): Promise<SendOutcome[]> {
    return this.answer({ kind: "batch", emails, key: options.idempotencyKey });
  }

  async sendOne(email: OutgoingEmail, options: SendOptions): Promise<SendOutcome> {
    const [outcome] = await this.answer({ kind: "one", emails: [email], key: options.idempotencyKey });
    return outcome as SendOutcome;
  }

  /** Toutes les adresses reçues, tous appels confondus. */
  get recipients(): string[] {
    return this.calls.flatMap((call) => call.emails.map((email) => email.to));
  }
}

export const SAMPLE_CONTENT: EmailContent = {
  version: 1,
  firstNameFallback: "cher ami",
  blocks: [
    { id: "b1", type: "heading", text: "Notre newsletter" },
    {
      id: "b2",
      type: "text",
      items: [
        {
          kind: "paragraph",
          spans: [{ text: "Bonjour " }, { variable: "firstName" }, { text: ", voici les nouvelles." }],
        },
      ],
    },
    { id: "b3", type: "button", label: "Lire", url: "https://exemple.fr/actu" },
  ],
};

/** Expéditeur complet (sans lui, aucun envoi) ; plafonds optionnels. */
export async function setupSender(
  ws: Pick<TestWorkspace, "workspaceId">,
  limits: { daily?: number; monthly?: number } = {},
) {
  const values = {
    workspaceId: ws.workspaceId,
    senderName: "Medo BLM",
    replyToEmail: "medo@exemple.fr",
    legalName: "BLM Consulting SAS",
    legalAddress: "1 rue de la Paix, 75002 Paris",
    ...(limits.daily ? { dailyLimit: limits.daily } : {}),
    ...(limits.monthly ? { monthlyLimit: limits.monthly } : {}),
  };
  await db.insert(emailSettings).values(values).onConflictDoUpdate({ target: emailSettings.workspaceId, set: values });
}

/** `count` contacts au consentement valide (insertion directe, adresses uniques), plus d'éventuels autres états. */
export async function insertGrantedContacts(
  ws: Pick<TestWorkspace, "workspaceId">,
  count: number,
  extra: Partial<typeof contacts.$inferInsert> = {},
): Promise<string[]> {
  const suffix = uniqueSuffix();
  const rows = Array.from({ length: count }, (_, i) => ({
    workspaceId: ws.workspaceId,
    email: `g-${suffix}-${i}@test.invalid`,
    firstName: i % 2 === 0 ? "Awa" : null,
    consentStatus: "granted",
    consentAt: new Date("2026-01-01T00:00:00Z"),
    consentSource: "Quiz : Talent",
    ...extra,
  }));
  const ids: string[] = [];
  for (let start = 0; start < rows.length; start += 500) {
    const inserted = await db
      .insert(contacts)
      .values(rows.slice(start, start + 500))
      .returning({ id: contacts.id });
    ids.push(...inserted.map((row) => row.id));
  }
  return ids;
}

/** Brouillon complet prêt à lancer, ciblage « tous » par défaut. */
export async function createReadyCampaign(
  ws: TestWorkspace,
  target: Parameters<typeof updateCampaign>[1]["target"] = { mode: "all" },
  name = `Campagne ${uniqueSuffix()}`,
): Promise<string> {
  const created = await createCampaign(ws.ctx(), name);
  if (!created.success) throw new Error("campagne non créée");
  const updated = await updateCampaign(ws.ctx(), {
    campaignId: created.data.id,
    subject: "Bonjour {{prenom}}, nos nouvelles",
    previewText: "Les nouvelles du mois",
    content: SAMPLE_CONTENT,
    target,
  });
  if (!updated.success) throw new Error(`campagne non mise à jour : ${updated.error}`);
  return created.data.id;
}

/** Lance avec le décompte réel relu (comme l'interface après confirmation). */
export async function launchWithPreview(ws: TestWorkspace, campaignId: string) {
  const preview = await previewRecipients(ws.ctx(), { campaignId, page: 1 });
  if (!preview.success) throw new Error("récapitulatif impossible");
  return launchCampaign(ws.ctx(), { campaignId, expectedRecipientCount: preview.data.recipientCount });
}

export async function createSegmentWithTag(ws: TestWorkspace, tagId: string, name = `Seg ${uniqueSuffix()}`) {
  const [row] = await db
    .insert(segments)
    .values({ workspaceId: ws.workspaceId, name, filters: { tagIds: [tagId] } })
    .returning({ id: segments.id });
  if (!row) throw new Error("segment non créé");
  return row.id;
}

export async function deleteSegment(id: string) {
  await db.delete(segments).where(eq(segments.id, id));
}
