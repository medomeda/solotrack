// Route publique du quiz et attribution (épic 2.5, ADR 007) : le canal ne vient QUE du serveur ; valeurs de trafic
// hostiles bornées, normalisées, sans erreur 500 ni violation de CHECK. Base blm_test, SANS session.
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, interactions, publicRateLimits, quizSubmissions, quizVisits } from "@/db/schema";
import { db } from "@/lib/db";
import { hashIp, rateLimitKeys } from "@/server/services/rate-limit";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
import { ageSubmission, createPublishedQuiz, newSessionId, type QuizFixture } from "@/test/quiz-fixtures";

import { POST } from "./route";

const APP_ORIGIN = new URL(process.env.BETTER_AUTH_URL ?? "http://localhost:3090").origin;

let ws: TestWorkspace;
let quizId: string;
let slug: string;
let fixture: QuizFixture;
let ip: string;
const usedIps: string[] = [];
const previousTrustProxy = process.env.TRUST_PROXY;

beforeEach(async () => {
  process.env.TRUST_PROXY = "1";
  ip = `198.51.100.${Math.floor(Math.random() * 250)}-${uniqueSuffix()}`;
  usedIps.push(ip);
  ws = await createTestWorkspace("route-attr");
  ({ quizId, slug, fixture } = await createPublishedQuiz(ws));
});
afterEach(async () => {
  process.env.TRUST_PROXY = previousTrustProxy;
  const hashes = usedIps.map((value) => hashIp(value));
  await db
    .delete(publicRateLimits)
    .where(
      inArray(publicRateLimits.key, [
        ...hashes.map(rateLimitKeys.public),
        ...hashes.map((hash) => rateLimitKeys.quizEvent(quizId, hash)),
        ...hashes.map((hash) => rateLimitKeys.quizComplete(quizId, hash)),
      ]),
    );
  await cleanup();
});

async function call(body: unknown) {
  const response = await POST(
    new Request(`${APP_ORIGIN}/api/public/q/${slug}`, {
      method: "POST",
      headers: { "x-forwarded-for": `${ip}, 10.0.0.1`, origin: APP_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ slug }) },
  );
  const text = await response.text();
  return { status: response.status, text };
}

const newEmail = () => `route-attr-${uniqueSuffix()}@test.invalid`;
const answers = () => [fixture.answers[0]?.a, fixture.answers[1]?.b];

/** Quiz passé de bout en bout (avant le résultat) avec un trafic donné ; renvoie le contact créé. */
async function pass(traffic: { utm?: Record<string, string>; referrer?: string }, heardFrom?: string) {
  const sessionId = newSessionId();
  expect((await call({ type: "visit", sessionId, ...traffic })).status).toBe(204);
  expect(
    (await call({ type: "start", sessionId, renderedVersionId: "00000000-0000-4000-8000-000000000000", ...traffic }))
      .status,
  ).toBe(200);
  await ageSubmission(quizId, sessionId);
  const email = newEmail();
  const done = await call({
    type: "complete",
    sessionId,
    answerIds: answers(),
    contact: { email, consent: true, ...(heardFrom ? { heardFrom } : {}) },
    ...traffic,
  });
  expect(done.status).toBe(200);
  const [contact] = await db.select().from(contacts).where(eq(contacts.email, email));
  return contact;
}

describe("le navigateur ne peut pas fournir de canal", () => {
  const forged: Record<string, unknown>[] = [
    { channel: "facebook" },
    { acquisitionChannel: "facebook" },
    { campaign: "gratuit" },
    { acquisitionCampaign: "gratuit" },
    { isAcquisitionDeclared: true },
    { utm: { source: "fb", channel: "facebook" } },
    { utm: { source: "fb", acquisitionChannel: "facebook" } },
  ];

  it("visit, start, complete, capture : toute clé de canal ou de campagne est refusée (400), rien n'est écrit", async () => {
    const sessionId = newSessionId();
    const view = await call({
      type: "start",
      sessionId,
      renderedVersionId: "00000000-0000-4000-8000-000000000000",
    });
    expect(view.status).toBe(200);
    await ageSubmission(quizId, sessionId);

    for (const extra of forged) {
      const events = [
        { type: "visit", sessionId: newSessionId() },
        { type: "start", sessionId: newSessionId(), renderedVersionId: "00000000-0000-4000-8000-000000000000" },
        { type: "complete", sessionId, answerIds: answers(), contact: { email: newEmail(), consent: true } },
        {
          type: "capture",
          sessionId,
          submissionId: "00000000-0000-4000-8000-000000000001",
          contact: { email: newEmail(), consent: true },
        },
      ];
      for (const event of events) {
        expect((await call({ ...event, ...extra })).status, JSON.stringify({ ...event, ...extra })).toBe(400);
      }
      // Clé de canal glissée dans les coordonnées
      const inContact = await call({
        type: "complete",
        sessionId,
        answerIds: answers(),
        contact: { email: newEmail(), consent: true, ...extra },
      });
      expect(inContact.status).toBe(400);
    }

    expect(await db.select().from(contacts).where(eq(contacts.workspaceId, ws.workspaceId))).toHaveLength(0);
    expect(await db.select().from(quizVisits).where(eq(quizVisits.quizId, quizId))).toHaveLength(0);
    const [submission] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId));
    expect(submission?.status).toBe("started");
  });

  it("le canal du contact vient du trafic serveur, pas d'un champ « connu par » qui contredirait les UTM", async () => {
    const contact = await pass({ utm: { source: "linkedin" } }, "Facebook");
    expect(contact?.acquisitionChannel).toBe("linkedin");
    expect(contact?.isAcquisitionDeclared).toBe(false);
  });
});

describe("valeurs de trafic hostiles", () => {
  const hostile: [string, { utm?: Record<string, string>; referrer?: string }][] = [
    ["HTML", { utm: { source: "<script>alert(1)</script>", campaign: "<img src=x onerror=alert(1)>" } }],
    [
      "100 caractères exactement",
      { utm: { source: "s".repeat(100), medium: "m".repeat(100), campaign: "c".repeat(100) } },
    ],
    ["caractères de contrôle", { utm: { source: "fa\u0001ce\u0007book", campaign: "ca\u001bmp\ragne\nx" } }],
    ["majuscules et accents", { utm: { source: "  FACEBOOK  ", campaign: "Reconversion Été 2026 É" } }],
    ["unicode, emojis et arabe", { utm: { source: "فيسبوك", campaign: "🚀🚀🚀 تسويق" } }],
    ["emojis seuls en campagne", { utm: { source: "fb", campaign: "🚀".repeat(40) } }],
    ["lettres astrales à la borne", { utm: { source: "x", campaign: "𝒜".repeat(49) + "é" } }],
    ["Hangul décomposable", { utm: { source: "x", campaign: "한".repeat(50) } }],
    ["référent hostile", { referrer: "https://" + "a".repeat(80) + ".example.com/<script>?x=1" }],
    ["référent non http", { referrer: "javascript:alert(1)" }],
  ];

  for (const [label, traffic] of hostile) {
    it(`${label} : accepté, normalisé, borné à 100 caractères, aucune erreur serveur`, async () => {
      const contact = await pass(traffic);
      expect(contact).toBeDefined();
      expect(contact?.acquisitionChannel).toBeTruthy();
      const campaign = contact?.acquisitionCampaign ?? null;
      if (campaign !== null) {
        expect(Array.from(campaign).length).toBeLessThanOrEqual(100);
        // Seulement lettres, chiffres et tirets : ni HTML, ni espace, ni caractère de contrôle
        expect(campaign).toMatch(/^[\p{L}\p{N}-]+$/u);
        expect(campaign).toBe(campaign.toLowerCase());
      }
      const [activity] = await db
        .select({ metadata: interactions.metadata })
        .from(interactions)
        .where(eq(interactions.contactId, contact?.id ?? ""));
      expect(activity).toBeDefined();
    });
  }

  it("valeurs au-delà de 100 caractères ou avec NUL : refusées (400), aucune écriture", async () => {
    for (const utm of [{ source: "s".repeat(101) }, { campaign: "c".repeat(101) }, { source: "a\u0000b" }]) {
      expect((await call({ type: "visit", sessionId: newSessionId(), utm })).status).toBe(400);
    }
    expect(await db.select().from(quizVisits).where(eq(quizVisits.quizId, quizId))).toHaveLength(0);
  });

  it("une source valide en minuscules et une campagne accentuée donnent le canal et la campagne normalisée", async () => {
    const contact = await pass({ utm: { source: "  FACEBOOK  ", campaign: "Reconversion Été 2026" } });
    expect(contact?.acquisitionChannel).toBe("facebook");
    expect(contact?.acquisitionCampaign).toBe("reconversion-ete-2026");
  });
});
