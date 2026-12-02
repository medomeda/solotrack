// Désinscription par jeton (base blm_test) : valide, falsifié, autre workspace, idempotence, un clic, réabonnement, isolation.
import { eq, like } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { GET, POST } from "@/app/api/public/email/unsubscribe/[jeton]/route";
import { contacts, emailMessages, interactions, publicRateLimits } from "@/db/schema";
import { db } from "@/lib/db";
import { NIL_UUID, signUnsubscribeToken } from "@/server/email/unsubscribe-token";
import { dispatchEmails } from "@/server/services/email-dispatch";
import { describeToken, resubscribeByToken, unsubscribeByToken } from "@/server/services/unsubscribe";
import {
  createReadyCampaign,
  FakeTransport,
  insertGrantedContacts,
  launchWithPreview,
  setupSender,
} from "@/test/email-fixtures";
import { cleanup, createTestWorkspace, type TestWorkspace } from "@/test/helpers";

let a: TestWorkspace;
let b: TestWorkspace;
let contactA: string;
let contactB: string;
let campaignId: string;
let messageA: string;

beforeEach(async () => {
  await db.delete(publicRateLimits).where(like(publicRateLimits.key, "unsubscribe:%"));
  a = await createTestWorkspace("unsub-a");
  b = await createTestWorkspace("unsub-b");
  await setupSender(a);
  [contactA] = (await insertGrantedContacts(a, 1)) as [string];
  [contactB] = (await insertGrantedContacts(b, 1)) as [string];
  campaignId = await createReadyCampaign(a);
  await launchWithPreview(a, campaignId);
  const [message] = await db.select().from(emailMessages).where(eq(emailMessages.campaignId, campaignId));
  messageA = message?.id as string;
});
afterEach(cleanup);
afterAll(async () => {
  await db.delete(publicRateLimits).where(like(publicRateLimits.key, "unsubscribe:%"));
});

const tokenFor = (workspaceId: string, contactId: string, messageId = messageA) =>
  signUnsubscribeToken({ workspaceId, contactId, messageId });
const rowOf = async (id: string) => (await db.select().from(contacts).where(eq(contacts.id, id)))[0];
const activities = async (id: string) =>
  (await db.select().from(interactions).where(eq(interactions.contactId, id))).filter(
    (x) => x.type === "email_unsubscribed",
  );
const params = (jeton: string) => ({ params: Promise.resolve({ jeton }) });
const post = (jeton: string) =>
  POST(new Request("http://localhost/x", { method: "POST", body: "List-Unsubscribe=One-Click" }), params(jeton));

describe("page : description du jeton", () => {
  it("jeton valide : adresse masquée, état ; jamais l'adresse complète", async () => {
    const description = await describeToken(tokenFor(a.workspaceId, contactA));
    expect(description).toMatchObject({ valid: true, isTest: false, isUnsubscribed: false, senderName: "Medo BLM" });
    if (description.valid) expect(description.maskedEmail).toMatch(/^g\*\*\*@test\.invalid$/);
  });

  it("jeton falsifié, tronqué, vide, ou contact supprimé : même réponse « invalide »", async () => {
    const token = tokenFor(a.workspaceId, contactA);
    const tampered = `${token.slice(0, -3)}AAA`;
    await db.delete(contacts).where(eq(contacts.id, contactB));
    for (const bad of [tampered, token.slice(0, 20), "", "x.y.z", tokenFor(b.workspaceId, contactB)]) {
      expect(await describeToken(bad)).toEqual({ valid: false });
      expect(await unsubscribeByToken(bad, "link")).toBe("invalid");
    }
    expect((await rowOf(contactA))?.consentStatus).toBe("granted");
  });

  it("jeton de test : message dédié, aucune désinscription enregistrée", async () => {
    const test = tokenFor(a.workspaceId, NIL_UUID, NIL_UUID);
    expect(await describeToken(test)).toMatchObject({ valid: true, isTest: true, maskedEmail: null });
    expect(await unsubscribeByToken(test, "link")).toBe("test");
    expect(await resubscribeByToken(test)).toBe("test");
  });
});

describe("désinscription", () => {
  it("sans connexion : contact désinscrit, Activité, message d'origine daté ; idempotent", async () => {
    const token = tokenFor(a.workspaceId, contactA);
    expect(await unsubscribeByToken(token, "link")).toBe("unsubscribed");
    expect(await unsubscribeByToken(token, "link")).toBe("already_unsubscribed");
    expect(await rowOf(contactA)).toMatchObject({ consentStatus: "withdrawn", consentWithdrawnReason: "link" });
    const list = await activities(contactA);
    expect(list).toHaveLength(1);
    expect(list[0]?.metadata).toMatchObject({ reason: "link", campaignId: null, messageId: messageA });
    const [message] = await db.select().from(emailMessages).where(eq(emailMessages.id, messageA));
    expect(message?.unsubscribedAt).toBeInstanceOf(Date);
    expect(message).toMatchObject({ status: "cancelled", skipReason: "unsubscribed" }); // l'envoi en attente est annulé
    expect(await describeToken(token)).toMatchObject({ valid: true, isUnsubscribed: true, canResubscribe: true });
  });

  it("un désinscrit ne reçoit rien : l'envoi en attente est annulé, la file ne le sert pas", async () => {
    await unsubscribeByToken(tokenFor(a.workspaceId, contactA), "link");
    const transport = new FakeTransport();
    await dispatchEmails({ workspaceId: a.workspaceId, transport });
    expect(transport.calls).toHaveLength(0);
  });

  it("POST un clic de la messagerie : immédiat, 200 identique pour un jeton valide ou non", async () => {
    const valid = await post(tokenFor(a.workspaceId, contactA));
    const invalid = await post("v1.faux.faux");
    expect(valid.status).toBe(200);
    expect(invalid.status).toBe(200);
    expect(await valid.text()).toBe(await invalid.text());
    expect(await rowOf(contactA)).toMatchObject({ consentStatus: "withdrawn", consentWithdrawnReason: "one_click" });
    expect((await rowOf(contactB))?.consentStatus).toBe("granted");
  });

  it("GET (ouverture, scanner de liens) : AUCUN effet, redirection vers la page de confirmation", async () => {
    const token = tokenFor(a.workspaceId, contactA);
    const response = await GET(new Request("http://localhost/api/public/email/unsubscribe/x"), params(token));
    expect(response.status).toBe(303);
    expect(response.headers.get("location")).toContain(`/desinscription/${encodeURIComponent(token)}`);
    expect((await rowOf(contactA))?.consentStatus).toBe("granted");
  });

  it("jeton très long, avec caractères exotiques ou encodage tordu : réponse identique, aucune exception, aucun effet", async () => {
    const valid = tokenFor(a.workspaceId, contactA);
    const hostile = [
      `${valid}${"A".repeat(5000)}`,
      "A".repeat(201),
      "é".repeat(150),
      "%00%0d%0a",
      `${valid}.extra`,
      "....",
      "v1..",
      "\u0000",
    ];
    const reference = await (await post("v1.faux.faux")).text();
    for (const bad of hostile) {
      expect(await describeToken(bad)).toEqual({ valid: false });
      expect(await unsubscribeByToken(bad, "one_click")).toBe("invalid");
      const response = await post(bad);
      expect(response.status).toBe(200);
      expect(await response.text()).toBe(reference);
    }
    // GET : un jeton hors format n'est jamais recopié dans l'adresse de redirection
    const long = await GET(new Request("http://localhost/api/public/email/unsubscribe/x"), params("A".repeat(5000)));
    expect(long.status).toBe(303);
    expect(long.headers.get("location")).toMatch(/\/desinscription\/invalide$/);
    expect((await rowOf(contactA))?.consentStatus).toBe("granted");
  });

  it("POST : réponse sans cache ; un jeton de test n'enregistre rien", async () => {
    const response = await post(tokenFor(a.workspaceId, NIL_UUID, NIL_UUID));
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect((await rowOf(contactA))?.consentStatus).toBe("granted");
    expect(await activities(contactA)).toHaveLength(0);
  });

  it("POST un clic : pas de plafond bas (les messageries partagent leurs IP, le jeton authentifie la demande)", async () => {
    // 32 > 30 : l'ancien plafond partagé avec la page et les boutons aurait répondu 429 (désinscription « à tout moment », RGPD)
    let status = 0;
    for (let i = 0; i < 32; i += 1) status = (await post("v1.faux.faux")).status;
    expect(status).not.toBe(429);
  });
});

describe("isolation entre workspaces", () => {
  it("un jeton qui mélange le workspace A et le contact de B ne désinscrit personne", async () => {
    // jeton authentique (signé) mais incohérent : workspace A, contact de B
    const crossed = tokenFor(a.workspaceId, contactB);
    expect(await unsubscribeByToken(crossed, "link")).toBe("invalid");
    expect((await rowOf(contactB))?.consentStatus).toBe("granted");
    expect((await rowOf(contactA))?.consentStatus).toBe("granted");
  });

  it("le jeton de A désinscrit uniquement le contact de A", async () => {
    await unsubscribeByToken(tokenFor(a.workspaceId, contactA), "link");
    expect((await rowOf(contactB))?.consentStatus).toBe("granted");
    expect(await activities(contactB)).toHaveLength(0);
  });
});

describe("réabonnement", () => {
  it("« Se réabonner » : valide de nouveau, Activité ; refusé après une plainte", async () => {
    const token = tokenFor(a.workspaceId, contactA);
    await unsubscribeByToken(token, "link");
    expect(await resubscribeByToken(token)).toBe("resubscribed");
    expect((await rowOf(contactA))?.consentStatus).toBe("granted");
    expect(await resubscribeByToken(token)).toBe("unchanged");

    await db
      .update(contacts)
      .set({ consentStatus: "withdrawn", consentWithdrawnAt: new Date(), consentWithdrawnReason: "complaint" })
      .where(eq(contacts.id, contactA));
    expect(await resubscribeByToken(token)).toBe("refused_complaint");
    expect(await describeToken(token)).toMatchObject({ valid: true, isUnsubscribed: true, canResubscribe: false });
    expect((await rowOf(contactA))?.consentStatus).toBe("withdrawn");
  });
});
