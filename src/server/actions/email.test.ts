// Actions d'envoi d'e-mails : rôles, isolation entre workspaces, e-mail de test, Expéditeur, cron, journaux sans donnée personnelle.
import { eq, like } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import {
  consentAttestations,
  contacts,
  emailCampaignSelection,
  emailMessages,
  emailSettings,
  publicRateLimits,
} from "@/db/schema";
import { db } from "@/lib/db";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { createReadyCampaign, insertGrantedContacts, launchWithPreview, setupSender } from "@/test/email-fixtures";
import { cleanup, createTestWorkspace, insertTestContact, sqlState, type TestWorkspace } from "@/test/helpers";

const { getWorkspaceContext } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
// `after()` n'existe que dans une requête : exécuté immédiatement avec un transport simulé (aucun réseau)
vi.mock("next/server", async (importOriginal) => ({ ...(await importOriginal<object>()), after: vi.fn() }));

import { GET as cronGet, POST as cronPost } from "@/app/api/cron/email-dispatch/route";

import { attestConsentAction, getConsentOverviewAction, previewAttestationAction } from "./consent";
import {
  addContactsToCampaignAction,
  cancelCampaignAction,
  createCampaignAction,
  createCampaignFromSelectionAction,
  deleteCampaignAction,
  duplicateCampaignAction,
  getCampaignAction,
  launchCampaignAction,
  listCampaignMessagesAction,
  listCampaignsAction,
  previewRecipientsAction,
  renderCampaignPreviewAction,
  retryFailedMessagesAction,
  sendTestEmailAction,
  updateCampaignAction,
} from "./email-campaigns";
import { confirmQuizConsentReviewAction, getEmailSettingsAction, updateEmailSettingsAction } from "./email-settings";

let a: TestWorkspace;
let b: TestWorkspace;
const actAs = (ws: TestWorkspace | null, role: WorkspaceRole = "admin") =>
  getWorkspaceContext.mockResolvedValue(ws ? ws.ctx(role) : null);

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  await db.delete(publicRateLimits).where(like(publicRateLimits.key, "email-test:%"));
  a = await createTestWorkspace("act-a");
  b = await createTestWorkspace("act-b");
  await setupSender(a);
  await setupSender(b);
});
afterEach(cleanup);

const SETTINGS = {
  senderName: "Medo",
  replyToEmail: "Medo@Exemple.fr ",
  legalName: "BLM SAS",
  legalAddress: "1 rue X",
  dailyLimit: 300,
  monthlyLimit: 5000,
  trackOpens: false,
};

describe("rôles", () => {
  it("non connecté : UNAUTHORIZED partout", async () => {
    actAs(null);
    for (const result of [
      await listCampaignsAction(),
      await launchCampaignAction({ campaignId: crypto.randomUUID(), expectedRecipientCount: 1 }),
      await updateEmailSettingsAction(SETTINGS),
      await attestConsentAction({}),
    ]) {
      expect(result).toMatchObject({ success: false, code: "UNAUTHORIZED" });
    }
  });

  it("lecture seule : consulte, ne rédige, ne teste, n'envoie, n'annule, ne règle rien", async () => {
    await insertGrantedContacts(a, 1);
    const campaignId = await createReadyCampaign(a);
    actAs(a, "viewer");
    expect((await listCampaignsAction()).success).toBe(true);
    expect((await getCampaignAction({ campaignId })).success).toBe(true);
    expect((await getEmailSettingsAction()).success).toBe(true);
    expect((await getConsentOverviewAction()).success).toBe(true);
    expect((await previewRecipientsAction({ campaignId })).success).toBe(true);
    const id = { campaignId };
    for (const result of [
      await createCampaignAction({ name: "x" }),
      await updateCampaignAction({ campaignId, name: "y" }),
      await duplicateCampaignAction(id),
      await sendTestEmailAction(id),
      await launchCampaignAction({ campaignId, expectedRecipientCount: 1 }),
      await cancelCampaignAction(id),
      await retryFailedMessagesAction(id),
      await deleteCampaignAction(id),
      await updateEmailSettingsAction(SETTINGS),
      await confirmQuizConsentReviewAction(),
      await previewAttestationAction({ scope: { kind: "ids", ids: [crypto.randomUUID()] } }),
    ]) {
      expect(result).toMatchObject({ success: false, code: "FORBIDDEN" });
    }
  });

  it("éditeur : rédige, teste, duplique ; n'envoie, n'annule, ne renvoie, ne supprime, n'atteste, ne règle rien", async () => {
    await insertGrantedContacts(a, 1);
    const campaignId = await createReadyCampaign(a);
    actAs(a, "editor");
    const created = await createCampaignAction({ name: "Brouillon éditeur" });
    expect(created.success).toBe(true);
    expect((await updateCampaignAction({ campaignId, name: "Renommée" })).success).toBe(true);
    expect((await duplicateCampaignAction({ campaignId })).success).toBe(true);
    expect(await sendTestEmailAction({ campaignId })).toMatchObject({
      success: true,
      data: { transport: "simulated" },
    });
    expect(
      (await renderCampaignPreviewAction({ subject: "S", content: { version: 1, firstNameFallback: "", blocks: [] } }))
        .success,
    ).toBe(true);

    expect(await launchCampaignAction({ campaignId, expectedRecipientCount: 1 })).toMatchObject({
      success: false,
      code: "FORBIDDEN",
    });
    expect(
      (await db.select().from(emailMessages).where(eq(emailMessages.campaignId, campaignId))).filter(
        (m) => m.kind === "campaign",
      ),
    ).toHaveLength(0);
    for (const result of [
      await cancelCampaignAction({ campaignId }),
      await retryFailedMessagesAction({ campaignId }),
      await deleteCampaignAction({ campaignId }),
      await updateEmailSettingsAction(SETTINGS),
      await confirmQuizConsentReviewAction(),
      await attestConsentAction({
        scope: { kind: "ids", ids: [crypto.randomUUID()] },
        proofReference: "p",
        acknowledged: true,
        expectedCount: 1,
      }),
    ]) {
      expect(result).toMatchObject({ success: false, code: "FORBIDDEN" });
    }
  });

  it("admin : lance (premier lot via after), annule, règle l'Expéditeur ; validation Zod avant tout", async () => {
    await insertGrantedContacts(a, 2);
    const campaignId = await createReadyCampaign(a);
    actAs(a, "admin");
    expect(await launchCampaignAction({ campaignId: "pas-un-uuid", expectedRecipientCount: 1 })).toMatchObject({
      success: false,
      code: "VALIDATION",
    });
    expect(await launchCampaignAction({ campaignId, expectedRecipientCount: 2 })).toMatchObject({
      success: true,
      data: { recipientCount: 2 },
    });
    expect(await cancelCampaignAction({ campaignId })).toMatchObject({ success: true });
    const settings = await updateEmailSettingsAction(SETTINGS);
    expect(settings).toMatchObject({
      success: true,
      data: {
        replyToEmail: "medo@exemple.fr",
        dailyLimit: 300,
        isComplete: true,
        missingFields: [],
        effectiveDailyLimit: 300,
      },
    });
    expect(await confirmQuizConsentReviewAction()).toMatchObject({ success: true });
    expect((await getEmailSettingsAction()).success && (await getEmailSettingsAction())).toMatchObject({
      data: { quizConsentReviewedAt: expect.any(String) },
    });
  });
});

describe("Expéditeur (Paramètres)", () => {
  it("injection d'en-tête, plafonds au-dessus de la plateforme, mensuel < quotidien : refusés", async () => {
    actAs(a, "admin");
    for (const bad of [
      { ...SETTINGS, senderName: "Medo\r\nBcc: x@y.fr" },
      { ...SETTINGS, senderName: "Medo <x@y.fr>" },
      { ...SETTINGS, senderName: 'Me"do' },
      { ...SETTINGS, replyToEmail: "pas-un-email" },
      { ...SETTINGS, replyToEmail: "a@b.fr, c@d.fr" },
    ]) {
      expect(await updateEmailSettingsAction(bad)).toMatchObject({ success: false, code: "VALIDATION" });
    }
    expect(await updateEmailSettingsAction({ ...SETTINGS, dailyLimit: 5000, monthlyLimit: 20000 })).toMatchObject({
      success: false,
      details: { reason: "limit_above_platform" },
    });
    expect(await updateEmailSettingsAction({ ...SETTINGS, dailyLimit: 400, monthlyLimit: 300 })).toMatchObject({
      success: false,
      details: { reason: "monthly_below_daily" },
    });
  });

  it("incomplet : champs manquants listés, mode simulé annoncé", async () => {
    await db.delete(emailSettings).where(eq(emailSettings.workspaceId, a.workspaceId));
    actAs(a, "viewer");
    const result = await getEmailSettingsAction();
    expect(result).toMatchObject({
      success: true,
      data: {
        isComplete: false,
        missingFields: ["senderName", "replyToEmail", "legalName", "legalAddress"],
        dailyLimit: 500,
        monthlyLimit: 10000,
        trackOpens: false,
        transport: { isSimulated: true, effectiveMode: "simulated" },
      },
    });
  });

  it("réglages d'un autre workspace jamais lus ni écrits", async () => {
    actAs(a, "admin");
    await updateEmailSettingsAction({ ...SETTINGS, legalName: "Raison A" });
    actAs(b, "admin");
    expect(await getEmailSettingsAction()).toMatchObject({ data: { legalName: "BLM Consulting SAS" } });
  });
});

describe("e-mail de test", () => {
  it("part à l'utilisateur connecté seulement, « [TEST] », pied de page, AUCUNE Activité, renvoyé à l'écran en simulé", async () => {
    const campaignId = await createReadyCampaign(a);
    actAs(a, "editor");
    const result = await sendTestEmailAction({ campaignId, to: "tiers@exemple.fr" });
    expect(result).toMatchObject({
      success: true,
      data: { transport: "simulated", rendered: { subject: expect.stringMatching(/^\[TEST\] /) } },
    });
    if (!result.success) return;
    expect(result.data.rendered?.html).toContain("BLM Consulting SAS");
    expect(result.data.rendered?.html).toContain("/desinscription/");
    expect(result.data.recipientMasked).toMatch(/^.\*\*\*@test\.invalid$/);
    const [message] = await db.select().from(emailMessages).where(eq(emailMessages.id, result.data.messageId));
    expect(message).toMatchObject({ kind: "test", contactId: null, status: "sent", transport: "simulated" });
    expect(message?.toEmail).toMatch(/@test\.invalid$/);
    expect(message?.toEmail).not.toBe("tiers@exemple.fr");
    const { interactions } = await import("@/db/schema");
    expect(await db.select().from(interactions).where(eq(interactions.workspaceId, a.workspaceId))).toHaveLength(0);
  });

  it("Expéditeur incomplet : refus avec renvoi vers Paramètres > Expéditeur", async () => {
    const campaignId = await createReadyCampaign(a);
    await db.update(emailSettings).set({ legalName: null }).where(eq(emailSettings.workspaceId, a.workspaceId));
    actAs(a, "admin");
    expect(await sendTestEmailAction({ campaignId })).toMatchObject({
      success: false,
      details: { reason: "sender_incomplete" },
      error: expect.stringContaining("Paramètres > Expéditeur"),
    });
  });

  it("10 tests par heure et par utilisateur", async () => {
    const campaignId = await createReadyCampaign(a);
    actAs(a, "admin");
    for (let i = 0; i < 10; i += 1) expect((await sendTestEmailAction({ campaignId })).success).toBe(true);
    expect(await sendTestEmailAction({ campaignId })).toMatchObject({
      success: false,
      details: { reason: "rate_limited" },
    });
  });
});

describe("isolation multi-tenant", () => {
  it("un membre de A ne lit, ne modifie, ne lance, n'annule ni ne supprime une Campagne de B", async () => {
    await insertGrantedContacts(b, 2);
    const foreign = await createReadyCampaign(b);
    actAs(a, "admin");
    const id = { campaignId: foreign };
    for (const result of [
      await getCampaignAction(id),
      await updateCampaignAction({ ...id, name: "piratée" }),
      await previewRecipientsAction(id),
      await sendTestEmailAction(id),
      await launchCampaignAction({ ...id, expectedRecipientCount: 2 }),
      await cancelCampaignAction(id),
      await retryFailedMessagesAction(id),
      await deleteCampaignAction(id),
      await duplicateCampaignAction(id),
      await listCampaignMessagesAction(id),
    ]) {
      expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    }
    const list = await listCampaignsAction();
    expect(list.success && list.data.map((c) => c.id)).not.toContain(foreign);
    actAs(b, "admin");
    expect(await getCampaignAction(id)).toMatchObject({
      success: true,
      data: { name: expect.any(String), status: "draft" },
    });
  });

  it("ciblage : Segment, Étiquette, contacts et brouillon d'un autre workspace refusés", async () => {
    const campaignId = await createReadyCampaign(a);
    const foreignContact = await insertTestContact(b);
    const { createSegmentWithTag } = await import("@/test/email-fixtures");
    const foreignSegment = await createSegmentWithTag(b, b.tagIds[0] as string);
    actAs(a, "admin");
    expect(
      await updateCampaignAction({ campaignId, target: { mode: "segment", segmentId: foreignSegment } }),
    ).toMatchObject({ code: "NOT_FOUND" });
    expect(
      await updateCampaignAction({ campaignId, target: { mode: "tags", tagIds: [b.tagIds[0] as string] } }),
    ).toMatchObject({ code: "NOT_FOUND" });
    expect(await createCampaignFromSelectionAction({ scope: { kind: "ids", ids: [foreignContact.id] } })).toMatchObject(
      { code: "NOT_FOUND" },
    );
    expect(await addContactsToCampaignAction({ contactIds: [foreignContact.id] })).toMatchObject({ code: "NOT_FOUND" });
    const foreignDraft = await createReadyCampaign(b, { mode: "selection" });
    const own = await insertTestContact(a);
    expect(await addContactsToCampaignAction({ contactIds: [own.id], campaignId: foreignDraft })).toMatchObject({
      code: "NOT_FOUND",
    });
  });

  it("la base refuse une sélection ou un message qui mélangerait deux workspaces", async () => {
    const campaignA = await createReadyCampaign(a);
    const contactB = await insertTestContact(b);
    expect(
      await sqlState(() =>
        db
          .insert(emailCampaignSelection)
          .values({ workspaceId: a.workspaceId, campaignId: campaignA, contactId: contactB.id }),
      ),
    ).toBe("23503");
    expect(
      await sqlState(() =>
        db
          .insert(emailMessages)
          .values({ workspaceId: b.workspaceId, campaignId: campaignA, contactId: contactB.id, dedupeKey: "croise" }),
      ),
    ).toBe("23503");
  });

  it("attestation et consentement : ceux de B restent intouchés, pièce rattachée au workspace de l'admin", async () => {
    const mine = await insertTestContact(a);
    const theirs = await insertTestContact(b);
    actAs(a, "admin");
    const result = await attestConsentAction({
      scope: { kind: "ids", ids: [mine.id, theirs.id] },
      proofReference: "Export 2024",
      acknowledged: true,
      expectedCount: 1,
    });
    expect(result).toMatchObject({ success: true, data: { contactCount: 1 } });
    expect((await db.select().from(contacts).where(eq(contacts.id, theirs.id)))[0]?.consentStatus).toBe("unknown");
    expect(
      await db.select().from(consentAttestations).where(eq(consentAttestations.workspaceId, b.workspaceId)),
    ).toHaveLength(0);
    expect(await getConsentOverviewAction()).toMatchObject({ data: { valid: 1, total: 1 } });
  });
});

describe("attestation : preuve et confirmation obligatoires", () => {
  it("sans preuve ou sans case « J'atteste » cochée : refus ; texte d'attestation exposé par l'aperçu", async () => {
    const contact = await insertTestContact(a);
    actAs(a, "admin");
    const base = { scope: { kind: "ids", ids: [contact.id] }, expectedCount: 1 };
    expect(await attestConsentAction({ ...base, proofReference: "   ", acknowledged: true })).toMatchObject({
      code: "VALIDATION",
    });
    expect(await attestConsentAction({ ...base, proofReference: "Preuve", acknowledged: false })).toMatchObject({
      code: "VALIDATION",
    });
    expect((await db.select().from(contacts).where(eq(contacts.id, contact.id)))[0]?.consentStatus).toBe("unknown");
    expect(await previewAttestationAction({ scope: base.scope })).toMatchObject({
      success: true,
      data: { willBecomeValid: 1, statementText: expect.stringContaining("J'atteste") },
    });
  });
});

describe("route du traitement planifié", () => {
  const call = (authorization?: string) =>
    cronGet(
      new Request("http://localhost/api/cron/email-dispatch", { headers: authorization ? { authorization } : {} }),
    );

  it("sans secret, avec un mauvais secret ou un secret tronqué : 401 sans détail, rien n'est traité", async () => {
    await insertGrantedContacts(a, 2);
    const campaignId = await createReadyCampaign(a);
    await launchWithPreview(a, campaignId);
    const secret = process.env.CRON_SECRET as string;
    for (const header of [
      undefined,
      "",
      "Bearer ",
      "Bearer faux",
      `Bearer ${secret.slice(0, -1)}`,
      secret,
      `bearer ${secret}`,
    ]) {
      const response = await call(header);
      expect(response.status).toBe(401);
      expect(await response.text()).toBe("");
    }
    expect(
      (await db.select().from(emailMessages).where(eq(emailMessages.campaignId, campaignId))).every(
        (m) => m.status === "queued",
      ),
    ).toBe(true);
  });

  it("CRON_SECRET absent : route fermée même avec un en-tête", async () => {
    const secret = process.env.CRON_SECRET;
    delete process.env.CRON_SECRET;
    try {
      expect((await call("Bearer ")).status).toBe(401);
      expect((await call("Bearer undefined")).status).toBe(401);
    } finally {
      process.env.CRON_SECRET = secret;
    }
  });

  it("secret correct : file traitée (transport simulé), compteurs seulement ; autres méthodes : 405", async () => {
    await insertGrantedContacts(a, 3);
    const campaignId = await createReadyCampaign(a);
    await launchWithPreview(a, campaignId);
    const response = await call(`Bearer ${process.env.CRON_SECRET}`);
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ success: true, data: { sent: 3 } });
    const rows = await db.select().from(emailMessages).where(eq(emailMessages.campaignId, campaignId));
    expect(rows.every((m) => m.status === "sent" && m.transport === "simulated")).toBe(true);
    expect(cronPost().status).toBe(405);
  });
});

describe("journaux sans donnée personnelle", () => {
  it("ni adresse, ni objet, ni jeton, ni nom dans les lignes émises (envoi, test, webhook, désinscription)", async () => {
    const lines: string[] = [];
    const spy = vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
      lines.push(String(chunk));
      return true;
    });
    try {
      const ids = await insertGrantedContacts(a, 3, { lastName: "Nomsecret" });
      const rows = await db
        .select({ email: contacts.email })
        .from(contacts)
        .where(eq(contacts.workspaceId, a.workspaceId));
      const campaignId = await createReadyCampaign(a);
      actAs(a, "admin");
      await launchCampaignAction({ campaignId, expectedRecipientCount: 3 });
      await sendTestEmailAction({ campaignId });
      const { dispatchEmails } = await import("@/server/services/email-dispatch");
      await dispatchEmails({ workspaceId: a.workspaceId });
      const { signUnsubscribeToken } = await import("@/server/email/unsubscribe-token");
      const { unsubscribeByToken } = await import("@/server/services/unsubscribe");
      const token = signUnsubscribeToken({
        workspaceId: a.workspaceId,
        contactId: ids[0] as string,
        messageId: crypto.randomUUID(),
      });
      await unsubscribeByToken(token, "link");
      await unsubscribeByToken("v1.falsifie.jeton", "link");
      const output = lines.join("");
      expect(output).toContain("email.dispatch.finish");
      expect(output).toContain("email.campaign.launched");
      for (const forbidden of [
        ...rows.map((r) => r.email),
        "Nomsecret",
        "nos nouvelles",
        token,
        "@test.invalid",
        "Medo BLM",
        "1 rue de la Paix",
      ]) {
        expect(output).not.toContain(forbidden);
      }
    } finally {
      spy.mockRestore();
    }
  });
});
