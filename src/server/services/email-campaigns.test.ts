// Campagnes (base blm_test) : ciblages, récapitulatif, lancement figé et concurrent, annulation, renvoi, duplication.
import { and, eq, inArray, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, contactTags, emailCampaignSelection, emailCampaigns, emailMessages } from "@/db/schema";
import { db } from "@/lib/db";
import { draftIssues } from "@/lib/email-ui";
import { getStarterTemplate } from "@/server/email/starter-templates";
import { withdrawConsentInTx } from "@/server/services/consent";
import {
  addContactsToCampaign,
  cancelCampaign,
  createCampaignFromSelection,
  deleteCampaign,
  duplicateCampaign,
  getCampaign,
  launchCampaign,
  launchIssues,
  listCampaignMessages,
  previewRecipients,
  relaunchDispatch,
  removeContactsFromCampaign,
  retryFailedMessages,
  updateCampaign,
} from "@/server/services/email-campaigns";
import { dispatchEmails } from "@/server/services/email-dispatch";
import { completeSender, loadEmailSettingsRow } from "@/server/services/email-settings";
import { createCampaignFromStarter } from "@/server/services/email-templates";
import { sendTestEmail } from "@/server/services/email-test";
import {
  createReadyCampaign,
  createSegmentWithTag,
  deleteSegment,
  FakeTransport,
  insertGrantedContacts,
  launchWithPreview,
  SAMPLE_CONTENT,
  setupSender,
} from "@/test/email-fixtures";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

let ws: TestWorkspace;
beforeEach(async () => {
  ws = await createTestWorkspace("camp");
  await setupSender(ws);
});
afterEach(cleanup);

const messagesOf = (campaignId: string) =>
  db.select().from(emailMessages).where(eq(emailMessages.campaignId, campaignId));
const withStatus = async (campaignId: string, status: string) =>
  (await messagesOf(campaignId)).filter((m) => m.status === status);

/** 3 valides + 1 inconnu + 1 désinscrit + 1 injoignable + 1 adresse invalide. */
async function seedMixed() {
  const valid = await insertGrantedContacts(ws, 3);
  const unknown = await insertTestContact(ws);
  const [unsubscribed] = await insertGrantedContacts(ws, 1);
  await db.transaction((tx) => withdrawConsentInTx(tx, ws.workspaceId, unsubscribed as string, "link"));
  const [unreachable] = await insertGrantedContacts(ws, 1, { unreachableAt: new Date() });
  const [invalid] = await insertGrantedContacts(ws, 1, { email: `sans-arobase-${Date.now()}` });
  return {
    valid,
    unknown: unknown.id,
    unsubscribed: unsubscribed as string,
    unreachable: unreachable as string,
    invalid: invalid as string,
  };
}

describe("récapitulatif avant l'envoi", () => {
  it("« N destinataires, M exclus » avec le motif de chaque exclusion", async () => {
    const s = await seedMixed();
    const campaignId = await createReadyCampaign(ws);
    const preview = await previewRecipients(ws.ctx(), { campaignId, page: 1 });
    expect(preview).toMatchObject({
      success: true,
      data: {
        recipientCount: 3,
        excludedCount: 4,
        excludedByReason: { unknown_consent: 1, unsubscribed: 1, unreachable: 1, invalid_email: 1 },
        targetLabel: "Tous les contacts éligibles",
      },
    });
    if (!preview.success) return;
    const reasons = new Map(preview.data.excluded.map((e) => [e.contactId, e.reason]));
    expect(reasons.get(s.unknown)).toBe("unknown_consent");
    expect(reasons.get(s.unsubscribed)).toBe("unsubscribed");
    expect(reasons.get(s.unreachable)).toBe("unreachable");
    expect(reasons.get(s.invalid)).toBe("invalid_email");
  });

  it("sans ciblage : refus explicite", async () => {
    const created = await createReadyCampaign(ws, null);
    expect(await previewRecipients(ws.ctx(), { campaignId: created, page: 1 })).toMatchObject({
      success: false,
      details: { reason: "no_target" },
    });
  });
});

describe("ciblages", () => {
  it("Segment : seulement ses contacts éligibles ; critère obsolète ignoré et compté ; Segment supprimé signalé", async () => {
    const [tagged] = await insertGrantedContacts(ws, 1);
    await insertGrantedContacts(ws, 2);
    const [taggedUnknown] = [(await insertTestContact(ws)).id];
    for (const id of [tagged, taggedUnknown]) {
      await db
        .insert(contactTags)
        .values({ workspaceId: ws.workspaceId, contactId: id as string, tagId: ws.tagIds[0] as string });
    }
    const segmentId = await createSegmentWithTag(ws, ws.tagIds[0] as string);
    const campaignId = await createReadyCampaign(ws, { mode: "segment", segmentId });
    const preview = await previewRecipients(ws.ctx(), { campaignId, page: 1 });
    expect(preview).toMatchObject({
      success: true,
      data: { recipientCount: 1, excludedCount: 1, targetLabel: expect.stringContaining("Segment") },
    });
    // Un Segment qui contient un exclu ne l'envoie pas
    const launched = await launchWithPreview(ws, campaignId);
    expect(launched.success).toBe(true);
    expect((await withStatus(campaignId, "queued")).map((m) => m.contactId)).toEqual([tagged]);
    expect((await withStatus(campaignId, "excluded")).map((m) => m.contactId)).toEqual([taggedUnknown]);

    const second = await createReadyCampaign(ws, { mode: "segment", segmentId });
    await deleteSegment(segmentId);
    expect(await previewRecipients(ws.ctx(), { campaignId: second, page: 1 })).toMatchObject({
      success: false,
      details: { reason: "segment_missing" },
    });
    expect((await getCampaign(ws.ctx(), second))?.targetIssue).toBe("segment_missing");
  });

  it("Étiquettes : « l'une au moins », sans doublon", async () => {
    const ids = await insertGrantedContacts(ws, 3);
    await db.insert(contactTags).values([
      { workspaceId: ws.workspaceId, contactId: ids[0] as string, tagId: ws.tagIds[0] as string },
      { workspaceId: ws.workspaceId, contactId: ids[0] as string, tagId: ws.tagIds[1] as string },
      { workspaceId: ws.workspaceId, contactId: ids[1] as string, tagId: ws.tagIds[1] as string },
    ]);
    const campaignId = await createReadyCampaign(ws, {
      mode: "tags",
      tagIds: [ws.tagIds[0] as string, ws.tagIds[1] as string],
    });
    const preview = await previewRecipients(ws.ctx(), { campaignId, page: 1 });
    expect(preview).toMatchObject({ success: true, data: { recipientCount: 2 } });
  });

  it("sélection fixe : instantané de la Liste, 1 contact éligible envoyé, contact seul non éligible refusé avec son motif", async () => {
    const [eligible] = await insertGrantedContacts(ws, 1);
    await insertGrantedContacts(ws, 2);
    const created = await createCampaignFromSelection(ws.ctx(), { scope: { kind: "ids", ids: [eligible as string] } });
    expect(created).toMatchObject({ success: true, data: { selectionCount: 1 } });
    if (!created.success) return;
    await updateCampaign(ws.ctx(), { campaignId: created.data.id, subject: "Test", content: SAMPLE_CONTENT });
    expect(await launchWithPreview(ws, created.data.id)).toMatchObject({ success: true, data: { recipientCount: 1 } });
    expect((await messagesOf(created.data.id)).map((m) => m.contactId)).toEqual([eligible]);

    const unknown = await insertTestContact(ws);
    const single = await createCampaignFromSelection(ws.ctx(), { scope: { kind: "ids", ids: [unknown.id] } });
    if (!single.success) throw new Error("fixture");
    await updateCampaign(ws.ctx(), { campaignId: single.data.id, subject: "Test", content: SAMPLE_CONTENT });
    const preview = await previewRecipients(ws.ctx(), { campaignId: single.data.id, page: 1 });
    expect(preview).toMatchObject({
      success: true,
      data: { recipientCount: 0, excludedByReason: { unknown_consent: 1 } },
    });
    expect(await launchCampaign(ws.ctx(), { campaignId: single.data.id, expectedRecipientCount: 1 })).toMatchObject({
      success: false,
      details: { reason: "no_recipients" },
    });
  });

  it("« tous les résultats du filtre » : liste fixe prise au moment de l'action", async () => {
    const ids = await insertGrantedContacts(ws, 3);
    const created = await createCampaignFromSelection(ws.ctx(), {
      scope: {
        kind: "filter",
        query: {
          q: "",
          types: [],
          stageIds: [],
          sourceIds: [],
          channels: [],
          marketing: ["valid"],
          tagIds: [],
          noTag: false,
          createdFrom: null,
          createdWithinDays: null,
          createdTo: null,
        },
        expectedCount: 3,
      },
    });
    expect(created).toMatchObject({ success: true, data: { selectionCount: 3 } });
    if (!created.success) return;
    // La liste ne bouge pas si les contacts changent ensuite
    await db.delete(contacts).where(eq(contacts.id, ids[0] as string));
    const [count] = await db
      .select({ n: sql<number>`count(*)::int` })
      .from(emailCampaignSelection)
      .where(eq(emailCampaignSelection.campaignId, created.data.id));
    expect(count?.n).toBe(2); // supprimer le contact le retire (cascade, droit à l'effacement)
    // Filtre dont le décompte a changé : refus
    const stale = await createCampaignFromSelection(ws.ctx(), {
      scope: {
        kind: "filter",
        query: {
          q: "",
          types: [],
          stageIds: [],
          sourceIds: [],
          channels: [],
          marketing: ["valid"],
          tagIds: [],
          noTag: false,
          createdFrom: null,
          createdWithinDays: null,
          createdTo: null,
        },
        expectedCount: 99,
      },
    });
    expect(stale).toMatchObject({ success: false, code: "VALIDATION" });
  });

  it("« Ajouter à une campagne » : brouillon existant ou nouveau, n'envoie rien ; refusé sur un autre ciblage", async () => {
    const [one] = await insertGrantedContacts(ws, 1);
    const fresh = await addContactsToCampaign(ws.ctx(), { contactIds: [one as string] });
    expect(fresh).toMatchObject({ success: true, data: { created: true, selectionCount: 1 } });
    if (!fresh.success) return;
    const [two] = await insertGrantedContacts(ws, 1);
    expect(
      await addContactsToCampaign(ws.ctx(), { contactIds: [two as string], campaignId: fresh.data.id }),
    ).toMatchObject({
      success: true,
      data: { created: false, selectionCount: 2 },
    });
    expect(await messagesOf(fresh.data.id)).toHaveLength(0);
    const other = await createReadyCampaign(ws, { mode: "all" });
    expect(await addContactsToCampaign(ws.ctx(), { contactIds: [one as string], campaignId: other })).toMatchObject({
      success: false,
      details: { reason: "target_not_selection" },
    });
    expect(
      await removeContactsFromCampaign(ws.ctx(), { campaignId: fresh.data.id, contactIds: [one as string] }),
    ).toMatchObject({
      success: true,
      data: { selectionCount: 1 },
    });
  });
});

describe("lancement", () => {
  it("fige les destinataires : décompte confirmé = messages créés, aucun exclu servi", async () => {
    await seedMixed();
    const campaignId = await createReadyCampaign(ws);
    const result = await launchWithPreview(ws, campaignId);
    expect(result).toMatchObject({
      success: true,
      data: {
        recipientCount: 3,
        excludedCounts: { unknown_consent: 1, unsubscribed: 1, unreachable: 1, invalid_email: 1 },
      },
    });
    expect(await withStatus(campaignId, "queued")).toHaveLength(3);
    const excluded = await withStatus(campaignId, "excluded");
    expect(excluded).toHaveLength(4);
    expect(excluded.every((m) => m.skipReason !== null)).toBe(true);
    const campaign = await getCampaign(ws.ctx(), campaignId);
    expect(campaign).toMatchObject({
      status: "sending",
      recipientCount: 3,
      targetLabel: "Tous les contacts éligibles",
    });

    const transport = new FakeTransport();
    await dispatchEmails({ workspaceId: ws.workspaceId, transport });
    const sentTo = new Set(transport.recipients);
    const excludedEmails = await db
      .select({ email: contacts.email })
      .from(contacts)
      .where(
        and(
          eq(contacts.workspaceId, ws.workspaceId),
          sql`${contacts.id} in (${sql.join(
            excluded.map((m) => sql`${m.contactId}::uuid`),
            sql`, `,
          )})`,
        ),
      );
    for (const row of excludedEmails) expect(sentTo.has(row.email)).toBe(false);
    expect(sentTo.size).toBe(3);
  });

  it("modifier les contacts ou le Segment après « Envoyer » ne change pas l'envoi", async () => {
    const ids = await insertGrantedContacts(ws, 3);
    const campaignId = await createReadyCampaign(ws);
    await launchWithPreview(ws, campaignId);
    await insertGrantedContacts(ws, 5); // arrivés après
    expect(await withStatus(campaignId, "queued")).toHaveLength(3);
    expect((await messagesOf(campaignId)).map((m) => m.contactId).sort()).toEqual([...ids].sort());
  });

  it("décompte vu différent du décompte réel : refus, rien créé ni lancé", async () => {
    await insertGrantedContacts(ws, 3);
    const campaignId = await createReadyCampaign(ws);
    const result = await launchCampaign(ws.ctx(), { campaignId, expectedRecipientCount: 2 });
    expect(result).toMatchObject({ success: false, details: { reason: "count_changed", currentCount: 3 } });
    expect(await messagesOf(campaignId)).toHaveLength(0);
    expect((await getCampaign(ws.ctx(), campaignId))?.status).toBe("draft");
  });

  it("deux lancements simultanés : un seul passe, un seul message par contact", async () => {
    await insertGrantedContacts(ws, 40);
    const campaignId = await createReadyCampaign(ws);
    const results = await Promise.all([
      launchCampaign(ws.ctx(), { campaignId, expectedRecipientCount: 40 }),
      launchCampaign(ws.ctx(), { campaignId, expectedRecipientCount: 40 }),
    ]);
    expect(results.filter((r) => r.success)).toHaveLength(1);
    expect(results.find((r) => !r.success)).toMatchObject({ code: "DUPLICATE" });
    expect(await messagesOf(campaignId)).toHaveLength(40);
  });

  it("second lancement après coup : DUPLICATE ; contenu modifié après lancement refusé ; contrainte d'unicité en base", async () => {
    await insertGrantedContacts(ws, 2);
    const campaignId = await createReadyCampaign(ws);
    await launchWithPreview(ws, campaignId);
    expect(await launchCampaign(ws.ctx(), { campaignId, expectedRecipientCount: 2 })).toMatchObject({
      success: false,
      code: "DUPLICATE",
    });
    expect(await updateCampaign(ws.ctx(), { campaignId, subject: "Autre" })).toMatchObject({
      success: false,
      details: { reason: "not_draft" },
    });
    const [message] = await messagesOf(campaignId);
    await expect(
      db.insert(emailMessages).values({
        workspaceId: ws.workspaceId,
        campaignId,
        contactId: message?.contactId,
        dedupeKey: message?.dedupeKey as string,
      }),
    ).rejects.toThrow();
  });

  it("contrôles bloquants : objet vide, aucun bloc, Expéditeur incomplet", async () => {
    await insertGrantedContacts(ws, 1);
    const campaignId = await createReadyCampaign(ws);
    await updateCampaign(ws.ctx(), {
      campaignId,
      subject: "",
      content: { version: 1, firstNameFallback: "", blocks: [] },
    });
    await db
      .delete((await import("@/db/schema")).emailSettings)
      .where(eq((await import("@/db/schema")).emailSettings.workspaceId, ws.workspaceId));
    const result = await launchCampaign(ws.ctx(), { campaignId, expectedRecipientCount: 1 });
    expect(result).toMatchObject({ success: false, details: { reason: "launch_blocked" } });
    const issues = !result.success ? (result.details?.issues ?? []) : [];
    expect(issues.join(" ")).toMatch(/objet/i);
    expect(issues.join(" ")).toMatch(/bloc/i);
    expect(issues.join(" ")).toMatch(/Paramètres > Expéditeur/);
    expect((await getCampaign(ws.ctx(), campaignId))?.status).toBe("draft");
  });
});

describe("annulation, renvoi, duplication, suppression", () => {
  it("annuler : les messages en attente sont annulés, ceux déjà partis restent ; idempotent", async () => {
    await insertGrantedContacts(ws, 5);
    const campaignId = await createReadyCampaign(ws);
    await launchWithPreview(ws, campaignId);
    const [first] = await withStatus(campaignId, "queued");
    await db
      .update(emailMessages)
      .set({ status: "sent", sentAt: new Date(), transport: "simulated" })
      .where(eq(emailMessages.id, first?.id as string));
    expect(await cancelCampaign(ws.ctx(), campaignId)).toMatchObject({ success: true, data: { cancelledMessages: 4 } });
    expect(await cancelCampaign(ws.ctx(), campaignId)).toMatchObject({ success: true, data: { cancelledMessages: 0 } });
    expect((await withStatus(campaignId, "cancelled")).every((m) => m.skipReason === "campaign_cancelled")).toBe(true);
    expect(await withStatus(campaignId, "sent")).toHaveLength(1);
    const transport = new FakeTransport();
    await dispatchEmails({ workspaceId: ws.workspaceId, transport });
    expect(transport.calls).toHaveLength(0);
    expect(await cancelCampaign(ws.ctx(), await createReadyCampaign(ws))).toMatchObject({
      success: false,
      code: "VALIDATION",
    });
  });

  it("renvoyer les échecs : seulement les échecs, jamais un message déjà servi", async () => {
    await insertGrantedContacts(ws, 4);
    const campaignId = await createReadyCampaign(ws);
    await launchWithPreview(ws, campaignId);
    let failures = 0;
    const transport = new FakeTransport((call) =>
      call.emails.map((_, i) =>
        i === 0 && failures++ === 0
          ? { status: "rejected", code: "validation" }
          : { status: "accepted", providerId: `re_${Math.random()}`, transport: "resend" },
      ),
    );
    await dispatchEmails({ workspaceId: ws.workspaceId, transport });
    expect(await withStatus(campaignId, "failed")).toHaveLength(1);
    expect((await getCampaign(ws.ctx(), campaignId))?.hasFailures).toBe(true);

    const retry = await retryFailedMessages(ws.ctx(), campaignId);
    expect(retry).toMatchObject({ success: true, data: { requeued: 1 } });
    expect((await getCampaign(ws.ctx(), campaignId))?.status).toBe("sending");
    const second = new FakeTransport();
    await dispatchEmails({ workspaceId: ws.workspaceId, transport: second });
    expect(second.recipients).toHaveLength(1);
    const firstRecipients = new Set(transport.recipients);
    // le renvoi ne sert que l'adresse en échec (qui n'avait pas été acceptée)
    expect(firstRecipients.has(second.recipients[0] as string)).toBe(true);
    expect(await withStatus(campaignId, "sent")).toHaveLength(4);
    expect((await getCampaign(ws.ctx(), campaignId))?.status).toBe("sent");
  });

  it("relancer l'envoi : rend échus les messages en attente (sans attendre la reprise), admin seulement côté action, jamais hors du workspace", async () => {
    await insertGrantedContacts(ws, 3);
    const campaignId = await createReadyCampaign(ws);
    await launchWithPreview(ws, campaignId);
    // Échec temporaire : les messages repartent en file avec une attente de reprise dans le futur
    const flaky = new FakeTransport((call) =>
      call.emails.map(() => ({ status: "retryable", code: "provider_unavailable" })),
    );
    await dispatchEmails({ workspaceId: ws.workspaceId, transport: flaky });
    const waiting = await messagesOf(campaignId);
    expect(waiting.every((m) => m.status === "queued" && (m.nextAttemptAt?.getTime() ?? 0) > Date.now())).toBe(true);
    // Sans relance, rien ne part avant l'échéance
    const early = new FakeTransport();
    await dispatchEmails({ workspaceId: ws.workspaceId, transport: early });
    expect(early.recipients).toHaveLength(0);

    expect(await relaunchDispatch(ws.ctx(), campaignId)).toMatchObject({ success: true, data: { pending: 3 } });
    const transport = new FakeTransport();
    await dispatchEmails({ workspaceId: ws.workspaceId, transport });
    expect(transport.recipients).toHaveLength(3);
    expect((await getCampaign(ws.ctx(), campaignId))?.status).toBe("sent");
    // Une Campagne terminée n'est plus relançable ; un autre workspace ne la voit pas
    expect(await relaunchDispatch(ws.ctx(), campaignId)).toMatchObject({ success: false, code: "VALIDATION" });
    const other = await createTestWorkspace("camp-autre");
    expect(await relaunchDispatch(other.ctx(), campaignId)).toMatchObject({ success: false, code: "NOT_FOUND" });
  });

  it("renvoyer les échecs : un contact désinscrit ou injoignable entre-temps n'est JAMAIS renvoyé", async () => {
    await insertGrantedContacts(ws, 4);
    const campaignId = await createReadyCampaign(ws);
    await launchWithPreview(ws, campaignId);
    const failing = new FakeTransport((call) => call.emails.map(() => ({ status: "rejected", code: "validation" })));
    await dispatchEmails({ workspaceId: ws.workspaceId, transport: failing });
    const failed = await withStatus(campaignId, "failed");
    expect(failed.length).toBeGreaterThan(0);
    const [unsubscribed, unreachable] = failed;
    await db.transaction((tx) =>
      withdrawConsentInTx(tx, ws.workspaceId, unsubscribed?.contactId as string, "one_click"),
    );
    await db
      .update(contacts)
      .set({ unreachableAt: new Date() })
      .where(eq(contacts.id, unreachable?.contactId as string));

    expect(await retryFailedMessages(ws.ctx(), campaignId)).toMatchObject({ success: true });
    const transport = new FakeTransport();
    await dispatchEmails({ workspaceId: ws.workspaceId, transport });
    const rows = new Map((await messagesOf(campaignId)).map((m) => [m.id, m]));
    expect(rows.get(unsubscribed?.id as string)).toMatchObject({ status: "skipped", skipReason: "unsubscribed" });
    expect(rows.get(unreachable?.id as string)).toMatchObject({ status: "skipped", skipReason: "unreachable" });
    const emails = (
      await db
        .select({ email: contacts.email })
        .from(contacts)
        .where(inArray(contacts.id, [unsubscribed?.contactId as string, unreachable?.contactId as string]))
    ).map((row) => row.email);
    for (const email of emails) expect(transport.recipients).not.toContain(email);
  });

  it("dupliquer : contenu et ciblage repris (hors sélection fixe), aucun destinataire figé", async () => {
    await insertGrantedContacts(ws, 2);
    const campaignId = await createReadyCampaign(ws, { mode: "all" }, "Newsletter de décembre");
    await launchWithPreview(ws, campaignId);
    const copy = await duplicateCampaign(ws.ctx(), campaignId);
    if (!copy.success) throw new Error("copie");
    const detail = await getCampaign(ws.ctx(), copy.data.id);
    expect(detail).toMatchObject({
      status: "draft",
      name: "Newsletter de décembre (copie)",
      subject: "Bonjour {{prenom}}, nos nouvelles",
      targetMode: "all",
      recipientCount: null,
    });
    expect(detail?.content).toEqual(SAMPLE_CONTENT);
    expect(await messagesOf(copy.data.id)).toHaveLength(0);

    const ids = await insertGrantedContacts(ws, 1);
    const selection = await createCampaignFromSelection(ws.ctx(), { scope: { kind: "ids", ids } });
    if (!selection.success) throw new Error("fixture");
    const selectionCopy = await duplicateCampaign(ws.ctx(), selection.data.id);
    if (!selectionCopy.success) throw new Error("copie");
    expect((await getCampaign(ws.ctx(), selectionCopy.data.id))?.targetMode).toBeNull();
  });

  it("supprimer : refusé en cours d'envoi ; une Campagne envoyée se supprime avec ses messages", async () => {
    await insertGrantedContacts(ws, 2);
    const campaignId = await createReadyCampaign(ws);
    await launchWithPreview(ws, campaignId);
    expect(await deleteCampaign(ws.ctx(), campaignId)).toMatchObject({
      success: false,
      details: { reason: "sending" },
    });
    await cancelCampaign(ws.ctx(), campaignId);
    expect(await deleteCampaign(ws.ctx(), campaignId)).toMatchObject({ success: true });
    expect(await messagesOf(campaignId)).toHaveLength(0);
    expect(await db.select().from(emailCampaigns).where(eq(emailCampaigns.id, campaignId))).toHaveLength(0);
  });

  it("liste des messages : exclus avec motif, filtrés par statut, adresses du workspace seulement", async () => {
    await seedMixed();
    const campaignId = await createReadyCampaign(ws);
    await launchWithPreview(ws, campaignId);
    const list = await listCampaignMessages(ws.ctx(), { campaignId, status: "excluded", page: 1 });
    expect(list).toMatchObject({ success: true, data: { total: 4 } });
    if (list.success) expect(list.data.items.every((item) => item.skipReason && item.contact?.email)).toBe(true);
  });
});

describe("garde-fou « emplacement à remplacer » (ADR 008 §19)", () => {
  async function starterDraft(key: Parameters<typeof createCampaignFromStarter>[1] = "starter:invitation-atelier") {
    await insertGrantedContacts(ws, 2);
    const created = await createCampaignFromStarter(ws.ctx(), key);
    if (!created.success) throw new Error("brouillon non créé");
    expect((await updateCampaign(ws.ctx(), { campaignId: created.data.id, target: { mode: "all" } })).success).toBe(
      true,
    );
    return created.data.id;
  }

  it("brouillon issu d'un Modèle de départ : lancement refusé (launch_blocked), aucun message créé", async () => {
    const campaignId = await starterDraft();
    const result = await launchWithPreview(ws, campaignId);
    expect(result).toMatchObject({ success: false, code: "VALIDATION", details: { reason: "launch_blocked" } });
    const issues = !result.success ? (result.details?.issues ?? []) : [];
    expect(issues).toContain("L'objet contient 2 emplacements à remplacer : [date], [Titre de l'atelier].");
    expect(issues.some((issue) => issue.startsWith("Le contenu contient "))).toBe(true);
    expect(issues).toContain("Le bouton « Je m'inscris » pointe vers un lien à remplacer.");
    expect(await messagesOf(campaignId)).toEqual([]);
    expect((await getCampaign(ws.ctx(), campaignId))?.status).toBe("draft");
  });

  it("après remplacement des emplacements et du lien : lancement accepté", async () => {
    const campaignId = await starterDraft();
    const updated = await updateCampaign(ws.ctx(), {
      campaignId,
      subject: "Atelier le 12 mars – Mieux s'organiser",
      previewText: "Une heure pour avancer concrètement.",
      content: {
        version: 1,
        firstNameFallback: "",
        blocks: [
          { id: "at-1", type: "logo" },
          { id: "at-2", type: "heading", text: "Mieux s'organiser" },
          {
            id: "at-3",
            type: "text",
            items: [{ kind: "paragraph", spans: [{ text: "Bonjour " }, { variable: "firstName" }, { text: "," }] }],
          },
          { id: "at-4", type: "button", label: "Je m'inscris", url: "https://exemple.fr/atelier" },
        ],
      },
    });
    expect(updated.success).toBe(true);
    const result = await launchWithPreview(ws, campaignId);
    expect(result).toMatchObject({ success: true, data: { recipientCount: 2 } });
  });

  it("e-mail de test permis sur un brouillon non corrigé", async () => {
    const campaignId = await starterDraft();
    const transport = new FakeTransport();
    const result = await sendTestEmail(ws.ctx(), { campaignId }, { transport });
    expect(result.success).toBe(true);
    expect(transport.calls).toHaveLength(1);
    // Seul le message de test est journalisé ; aucun message de Campagne
    expect((await messagesOf(campaignId)).map((m) => m.kind)).toEqual(["test"]);
  });

  it("parité : draftIssues (éditeur) et launchIssues (serveur) donnent les mêmes messages d'emplacement", async () => {
    const settings = await loadEmailSettingsRow(ws.workspaceId);
    expect(completeSender(settings)).toBeTruthy();
    for (const key of [
      "starter:invitation-atelier",
      "starter:annonce-offre",
      "starter:newsletter-mensuelle",
    ] as const) {
      const starter = getStarterTemplate(key);
      if (!starter) throw new Error("Modèle de départ absent");
      const server = launchIssues(
        { name: starter.name, subject: starter.subject, previewText: starter.previewText, content: starter.content },
        settings,
      );
      const client = draftIssues({
        name: starter.name,
        subject: starter.subject,
        previewText: starter.previewText,
        content: starter.content,
        hasTarget: true,
        senderComplete: true,
      }).map((issue) => issue.message);
      expect(server.length).toBeGreaterThan(0);
      expect(client).toEqual(server);
    }
  });

  it("parité sur toutes les zones : objet, aperçu, valeur de remplacement, lien du texte, plus de 3 liens", async () => {
    const settings = await loadEmailSettingsRow(ws.workspaceId);
    const button = (n: number) => ({
      id: `b${n}`,
      type: "button" as const,
      label: `Bouton ${n}`,
      url: `https://lien-a-remplacer.invalid/${n}`,
    });
    const campaign = {
      name: "[Nom interne]",
      subject: "Atelier le [date]",
      previewText: "Rendez-vous le [jour]",
      content: {
        version: 1 as const,
        firstNameFallback: "[prénom]",
        blocks: [
          {
            id: "t",
            type: "text" as const,
            items: [
              {
                kind: "paragraph" as const,
                spans: [{ text: "Voir " }, { text: "le programme", href: "https://exemple.invalid/p" }],
              },
            ],
          },
          ...[1, 2, 3].map(button),
        ],
      },
    };
    const server = launchIssues(campaign, settings);
    const client = draftIssues({ ...campaign, hasTarget: true, senderComplete: true }).map((issue) => issue.message);
    expect(client).toEqual(server);
    expect(server).toEqual([
      "L'objet contient un emplacement à remplacer : [date].",
      "Le texte d'aperçu contient un emplacement à remplacer : [jour].",
      "Le contenu contient un emplacement à remplacer : [prénom].",
      "Un lien du texte est à remplacer (« le programme »).",
      "Le bouton « Bouton 1 » pointe vers un lien à remplacer.",
      "Le bouton « Bouton 2 » pointe vers un lien à remplacer.",
      "Et 1 autre lien à remplacer.",
    ]);
  });
});
