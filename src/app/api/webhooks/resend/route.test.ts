// Webhook Resend (base blm_test, aucun réseau) : signature avant tout, idempotence, effets, isolation.
import { eq, like } from "drizzle-orm";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, emailEvents, emailMessages, emailSettings, interactions, publicRateLimits } from "@/db/schema";
import { db } from "@/lib/db";
import { computeSvixSignature } from "@/server/email/webhook-signature";
import { dispatchEmails } from "@/server/services/email-dispatch";
import {
  createReadyCampaign,
  FakeTransport,
  insertGrantedContacts,
  launchWithPreview,
  setupSender,
} from "@/test/email-fixtures";
import { cleanup, createTestWorkspace, type TestWorkspace } from "@/test/helpers";

import { DELETE, GET, POST } from "./route";

let ws: TestWorkspace;
let campaignId: string;
let providerIds: string[];

const SECRET = () => process.env.RESEND_WEBHOOK_SECRET as string;
let counter = 0;

function signed(
  payload: unknown,
  over: { id?: string; timestamp?: string; body?: string; secret?: string } = {},
): Request {
  const body = over.body ?? JSON.stringify(payload);
  const id = over.id ?? `msg_${Date.now()}_${counter++}`;
  const timestamp = over.timestamp ?? String(Math.floor(Date.now() / 1000));
  const signature = computeSvixSignature(over.secret ?? SECRET(), id, timestamp, body);
  return new Request("http://localhost/api/webhooks/resend", {
    method: "POST",
    headers: {
      "svix-id": id,
      "svix-timestamp": timestamp,
      "svix-signature": `v1,${signature}`,
      "content-type": "application/json",
    },
    body,
  });
}
const event = (type: string, emailId: string, data: Record<string, unknown> = {}) => ({
  type,
  created_at: new Date().toISOString(),
  data: { email_id: emailId, to: ["secret@exemple.fr"], subject: "Objet", ...data },
});

beforeEach(async () => {
  await db.delete(publicRateLimits).where(like(publicRateLimits.key, "webhook-invalid:%"));
  ws = await createTestWorkspace("hook");
  await setupSender(ws);
  await insertGrantedContacts(ws, 3);
  campaignId = await createReadyCampaign(ws);
  await launchWithPreview(ws, campaignId);
  await dispatchEmails({ workspaceId: ws.workspaceId, transport: new FakeTransport() });
  const rows = await db.select().from(emailMessages).where(eq(emailMessages.campaignId, campaignId));
  providerIds = rows.map((m) => m.providerMessageId as string);
});
afterEach(cleanup);
afterAll(async () => {
  await db.delete(publicRateLimits).where(like(publicRateLimits.key, "webhook-invalid:%"));
});

const messageOf = async (providerId: string) =>
  (await db.select().from(emailMessages).where(eq(emailMessages.providerMessageId, providerId)))[0];
const eventCount = async () =>
  (await db.select().from(emailEvents).where(eq(emailEvents.workspaceId, ws.workspaceId))).length;
const activitiesOf = async (contactId: string, type: string) =>
  (await db.select().from(interactions).where(eq(interactions.contactId, contactId))).filter((a) => a.type === type);

describe("signature vérifiée AVANT tout traitement", () => {
  it("en-têtes absents : 400, aucune écriture", async () => {
    const response = await POST(
      new Request("http://localhost/x", {
        method: "POST",
        body: JSON.stringify(event("email.delivered", providerIds[0] as string)),
      }),
    );
    expect(response.status).toBe(400);
    expect(await eventCount()).toBe(0);
    expect((await messageOf(providerIds[0] as string))?.status).toBe("sent");
  });

  it("signature invalide, mauvais secret, horodatage ancien : 400, aucun effet", async () => {
    const payload = event("email.complained", providerIds[0] as string);
    const bad = signed(payload, { secret: `whsec_${Buffer.from("autre-secret-0123456789").toString("base64")}` });
    const old = signed(payload, { timestamp: String(Math.floor(Date.now() / 1000) - 600) });
    const tampered = signed(payload);
    const tamperedBody = new Request(tampered.url, {
      method: "POST",
      headers: tampered.headers,
      body: `${JSON.stringify(payload)} `,
    });
    for (const request of [bad, old, tamperedBody]) expect((await POST(request)).status).toBe(400);
    expect(await eventCount()).toBe(0);
    const message = await messageOf(providerIds[0] as string);
    expect(message?.status).toBe("sent");
    const [contact] = await db
      .select()
      .from(contacts)
      .where(eq(contacts.id, message?.contactId as string));
    expect(contact?.consentStatus).toBe("granted");
  });

  it("signature calculée sur le corps BRUT : le JSON re-sérialisé autrement est refusé", async () => {
    const raw = `{"type":"email.delivered", "data":{"email_id":"${providerIds[0]}"}}`;
    const request = signed(null, { body: raw });
    const reserialized = new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: JSON.stringify(JSON.parse(raw)),
    });
    expect((await POST(reserialized)).status).toBe(400);
    expect((await POST(signed(null, { body: raw }))).status).toBe(200);
  });

  it("secret du webhook absent : 503, rien traité", async () => {
    const secret = process.env.RESEND_WEBHOOK_SECRET;
    delete process.env.RESEND_WEBHOOK_SECRET;
    try {
      const response = await POST(signed(event("email.delivered", providerIds[0] as string), { secret: secret }));
      expect(response.status).toBe(503);
      expect(await eventCount()).toBe(0);
    } finally {
      process.env.RESEND_WEBHOOK_SECRET = secret;
    }
  });

  it("corps signé mais non JSON : 400 ; échecs comptés par IP puis 429", async () => {
    expect((await POST(signed(null, { body: "pas du json" }))).status).toBe(400);
    let status = 0;
    for (let i = 0; i < 31; i += 1)
      status = (await POST(signed(event("email.delivered", "x"), { id: "", secret: "whsec_YQ==" }))).status;
    expect(status).toBe(429);
  });

  it("corps énorme : annoncé trop gros = 413 sans lecture ; signé mais trop gros = 400 ; aucun effet", async () => {
    const huge = JSON.stringify({ ...event("email.delivered", providerIds[0] as string), pad: "x".repeat(300 * 1024) });
    const announced = new Request("http://localhost/api/webhooks/resend", {
      method: "POST",
      headers: {
        "content-length": String(huge.length),
        "svix-id": "a",
        "svix-timestamp": "1",
        "svix-signature": "v1,x",
      },
      body: huge,
    });
    expect((await POST(announced)).status).toBe(413);
    // Signé et dans la limite annoncée (en-tête absent) mais plus gros que le plafond : refusé, rien écrit
    const request = signed(null, { body: huge });
    request.headers.delete("content-length");
    expect((await POST(request)).status).toBe(400);
    expect(await eventCount()).toBe(0);
    expect((await messageOf(providerIds[0] as string))?.status).toBe("sent");
  });

  it("autres méthodes : 405", async () => {
    expect(GET().status).toBe(405);
    expect(DELETE().status).toBe(405);
  });
});

describe("effets", () => {
  it("delivered : statut et date ; rejoué : un seul événement, un seul effet", async () => {
    const request = () => signed(event("email.delivered", providerIds[0] as string), { id: "msg_fixed_delivered" });
    expect((await POST(request())).status).toBe(200);
    expect((await POST(request())).status).toBe(200);
    expect(await eventCount()).toBe(1);
    const message = await messageOf(providerIds[0] as string);
    expect(message?.status).toBe("delivered");
    expect(message?.deliveredAt).toBeInstanceOf(Date);
    const [stored] = await db.select().from(emailEvents).where(eq(emailEvents.workspaceId, ws.workspaceId));
    expect(JSON.stringify(stored)).not.toContain("secret@exemple.fr");
    expect(JSON.stringify(stored)).not.toContain("Objet");
  });

  it("message inconnu ou type non géré : 200 sans aucune écriture", async () => {
    expect((await POST(signed(event("email.delivered", "re_inconnu")))).status).toBe(200);
    expect((await POST(signed(event("email.sent", providerIds[0] as string)))).status).toBe(200);
    expect((await POST(signed({ type: "domain.updated", data: {} }))).status).toBe(200);
    expect(await eventCount()).toBe(0);
  });

  it("rebond définitif : message rebondi, contact injoignable, Activité une seule fois (même sur un second événement)", async () => {
    const message = await messageOf(providerIds[0] as string);
    const bounce = (id: string) =>
      signed(
        event("email.bounced", providerIds[0] as string, {
          bounce: { type: "Permanent", subType: "General", message: "x@y.fr" },
        }),
        { id },
      );
    await POST(bounce("msg_b1"));
    await POST(bounce("msg_b2"));
    expect((await messageOf(providerIds[0] as string))?.status).toBe("bounced");
    const [contact] = await db
      .select()
      .from(contacts)
      .where(eq(contacts.id, message?.contactId as string));
    expect(contact?.unreachableAt).toBeInstanceOf(Date);
    expect(contact?.consentStatus).toBe("granted"); // joignabilité et consentement sont deux choses
    const activities = await activitiesOf(message?.contactId as string, "email_bounced");
    expect(activities).toHaveLength(1);
    expect(activities[0]?.metadata).toMatchObject({ campaignId, bounceType: "Permanent" });
    expect(JSON.stringify(activities[0])).not.toContain("x@y.fr");
  });

  it("rebond temporaire : événement conservé, aucun effet sur le contact", async () => {
    const message = await messageOf(providerIds[1] as string);
    await POST(
      signed(
        event("email.bounced", providerIds[1] as string, { bounce: { type: "Transient", subType: "MailboxFull" } }),
      ),
    );
    expect(await eventCount()).toBe(1);
    expect((await messageOf(providerIds[1] as string))?.status).toBe("sent");
    const [contact] = await db
      .select()
      .from(contacts)
      .where(eq(contacts.id, message?.contactId as string));
    expect(contact?.unreachableAt).toBeNull();
    expect(await activitiesOf(message?.contactId as string, "email_bounced")).toHaveLength(0);
  });

  it("plainte : désinscrit (motif complaint), Activité, envois en attente annulés", async () => {
    const message = await messageOf(providerIds[0] as string);
    // Un autre envoi en attente pour le même contact (autre Campagne)
    const other = await createReadyCampaign(ws);
    await launchWithPreview(ws, other);
    await POST(signed(event("email.complained", providerIds[0] as string), { id: "msg_c1" }));
    await POST(signed(event("email.complained", providerIds[0] as string), { id: "msg_c2" }));
    expect((await messageOf(providerIds[0] as string))?.status).toBe("complained");
    const [contact] = await db
      .select()
      .from(contacts)
      .where(eq(contacts.id, message?.contactId as string));
    expect(contact).toMatchObject({ consentStatus: "withdrawn", consentWithdrawnReason: "complaint" });
    const activities = await activitiesOf(message?.contactId as string, "email_unsubscribed");
    expect(activities).toHaveLength(1);
    expect(activities[0]?.metadata).toMatchObject({ reason: "complaint" });
    const pending = await db.select().from(emailMessages).where(eq(emailMessages.campaignId, other));
    const ofContact = pending.find((m) => m.contactId === message?.contactId);
    expect(ofContact).toMatchObject({ status: "cancelled", skipReason: "unsubscribed" });
  });

  it("événements en désordre : un « delivered » tardif ne fait pas reculer un rebond", async () => {
    await POST(
      signed(event("email.bounced", providerIds[0] as string, { bounce: { type: "Permanent", subType: "General" } })),
    );
    await POST(signed(event("email.delivered", providerIds[0] as string)));
    const message = await messageOf(providerIds[0] as string);
    expect(message?.status).toBe("bounced");
    expect(message?.deliveredAt).toBeInstanceOf(Date);
  });

  it("clic : événement conservé (lien), aucun changement de statut ; ouverture ignorée par défaut, conservée si activée", async () => {
    await POST(
      signed(event("email.clicked", providerIds[0] as string, { click: { link: "https://exemple.fr/actu" } })),
    );
    expect((await messageOf(providerIds[0] as string))?.status).toBe("sent");
    const [clicked] = await db.select().from(emailEvents).where(eq(emailEvents.type, "clicked"));
    expect(clicked?.data).toEqual({ link: "https://exemple.fr/actu" });

    await POST(signed(event("email.opened", providerIds[0] as string)));
    expect(await eventCount()).toBe(1);
    await db.update(emailSettings).set({ trackOpens: true }).where(eq(emailSettings.workspaceId, ws.workspaceId));
    await POST(signed(event("email.opened", providerIds[0] as string)));
    expect(await eventCount()).toBe(2);
  });

  it("échec côté fournisseur : message « failed » avec code générique", async () => {
    await POST(signed(event("email.failed", providerIds[2] as string, { failed: { reason: "x@y.fr" } })));
    expect(await messageOf(providerIds[2] as string)).toMatchObject({
      status: "failed",
      lastErrorCode: "provider_failed",
    });
  });

  it("le workspace vient du message : un workspace glissé dans la charge est ignoré", async () => {
    const other = await createTestWorkspace("hook-b");
    await POST(
      signed(
        event("email.delivered", providerIds[0] as string, {
          workspace_id: other.workspaceId,
          workspaceId: other.workspaceId,
        }),
      ),
    );
    const [stored] = await db
      .select()
      .from(emailEvents)
      .where(eq(emailEvents.providerEventId, (await db.select().from(emailEvents))[0]?.providerEventId as string));
    expect(stored?.workspaceId).toBe(ws.workspaceId);
  });
});
