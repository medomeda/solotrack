// Canal figé du premier contact (ADR 007 §3) — base blm_test : créé par une capture de quiz, jamais écrasé,
// absent pour l'API et l'import, tracé dans le metadata de l'Activité `quiz_completed`.
import { and, asc, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import type { AcquisitionChannel } from "@/db/constants";
import { contacts, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { contactApiSchema } from "@/server/schemas/contacts-api";
import { publicQuizEventSchema } from "@/server/schemas/public-quiz";
import { importContactsBatch, startContactImport } from "@/server/services/contact-import";
import { getContact, upsertContactByEmail, upsertContactInTx } from "@/server/services/contacts";
import {
  completeQuizSubmission,
  type PublishedQuiz,
  resolvePublishedQuiz,
  startQuizSubmission,
} from "@/server/services/public-quiz";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
import { ageSubmission, createPublishedQuiz, newSessionId, type QuizFixture } from "@/test/quiz-fixtures";

let a: TestWorkspace;
let quiz: PublishedQuiz;
let fixture: QuizFixture;

beforeEach(async () => {
  a = await createTestWorkspace("acq-a");
  const published = await createPublishedQuiz(a, `Talent ${uniqueSuffix()}`, {
    heardFrom: { enabled: true, options: ["Facebook", "Autre"], allowOther: false },
  });
  fixture = published.fixture;
  const resolved = await resolvePublishedQuiz(published.slug);
  if (!resolved) throw new Error("fixture");
  quiz = resolved;
});
afterEach(cleanup);

const newEmail = () => `acq-${uniqueSuffix()}@test.invalid`;

type Pass = {
  email?: string;
  utm?: { source?: string; medium?: string; campaign?: string };
  referrer?: string;
  heardFrom?: string;
};

/** Passage complet (capture avant le résultat) avec le trafic donné ; renvoie l'e-mail du contact. */
async function pass(options: Pass = {}): Promise<string> {
  const email = options.email ?? newEmail();
  const sessionId = newSessionId();
  await startQuizSubmission(quiz, {
    type: "start",
    sessionId,
    renderedVersionId: quiz.version.id,
    ...(options.utm ? { utm: options.utm } : {}),
    ...(options.referrer ? { referrer: options.referrer } : {}),
  });
  await ageSubmission(quiz.quizId, sessionId);
  const event = publicQuizEventSchema.parse({
    type: "complete",
    sessionId,
    answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a],
    contact: { email, consent: true, ...(options.heardFrom ? { heardFrom: options.heardFrom } : {}) },
  });
  if (event.type !== "complete") throw new Error("type");
  const outcome = await completeQuizSubmission(quiz, event);
  if (!outcome.ok) throw new Error(`passage refusé : ${outcome.reason}`);
  return email;
}

async function contactOf(email: string) {
  const [row] = await db
    .select({
      id: contacts.id,
      channel: contacts.acquisitionChannel,
      campaign: contacts.acquisitionCampaign,
      declared: contacts.isAcquisitionDeclared,
      updatedAt: contacts.updatedAt,
    })
    .from(contacts)
    .where(and(eq(contacts.workspaceId, a.workspaceId), eq(contacts.email, email)));
  if (!row) throw new Error("contact absent");
  return row;
}

async function passages(contactId: string) {
  const rows = await db
    .select({ metadata: interactions.metadata })
    .from(interactions)
    .where(and(eq(interactions.contactId, contactId), eq(interactions.type, "quiz_completed")))
    .orderBy(asc(interactions.createdAt), asc(interactions.id));
  return rows.map((row) => row.metadata ?? {});
}

describe("capture par un quiz : création du canal", () => {
  it("contact créé : canal et campagne normalisée du passage, non déclaré", async () => {
    const email = await pass({ utm: { source: "FB", medium: "social", campaign: "Reconversion Octobre" } });
    const row = await contactOf(email);
    expect(row).toMatchObject({ channel: "facebook", campaign: "reconversion-octobre", declared: false });

    const [metadata] = await passages(row.id);
    expect(metadata).toMatchObject({
      channel: "facebook",
      channelDeclared: false,
      campaign: "reconversion-octobre",
      utm: { source: "FB", campaign: "Reconversion Octobre" },
    });
  });

  it("référent seul : canal du référent, sans campagne (null)", async () => {
    const email = await pass({ referrer: "https://l.instagram.com/?u=x" });
    expect(await contactOf(email)).toMatchObject({ channel: "instagram", campaign: null, declared: false });
  });

  it("aucune donnée : Lien direct", async () => {
    const email = await pass();
    const row = await contactOf(email);
    expect(row).toMatchObject({ channel: "direct", campaign: null, declared: false });
    expect((await passages(row.id))[0]).toMatchObject({ channel: "direct", channelDeclared: false, campaign: null });
  });

  it("« connu par » seul : canal DÉCLARÉ, sur le contact et dans l'Activité", async () => {
    const email = await pass({ heardFrom: "Facebook" });
    const row = await contactOf(email);
    expect(row).toMatchObject({ channel: "facebook", declared: true });
    expect((await passages(row.id))[0]).toMatchObject({ channel: "facebook", channelDeclared: true });
  });

  it("source inconnue : Autre ; la campagne est bornée à 100 caractères", async () => {
    const email = await pass({ utm: { source: "zzz-inconnu", campaign: "C".repeat(100) } });
    expect(await contactOf(email)).toMatchObject({ channel: "other", campaign: "c".repeat(100) });
  });

  it("la fiche expose `acquisition` ; sans canal : null", async () => {
    const email = await pass({ utm: { source: "whatsapp", campaign: "Lancement" } });
    const row = await contactOf(email);
    expect((await getContact(a.ctx("viewer"), row.id))?.acquisition).toEqual({
      channel: "whatsapp",
      campaign: "lancement",
      isDeclared: false,
    });
    const manual = await insertTestContact(a);
    expect((await getContact(a.ctx(), manual.id))?.acquisition).toBeNull();
  });
});

describe("canal figé : jamais écrasé", () => {
  it("contact existant avec un canal qui repasse par un autre : garde le sien, le nouveau passage est dans le fil", async () => {
    const email = await pass({ utm: { source: "facebook" } });
    const before = await contactOf(email);
    await pass({ email, utm: { source: "instagram", campaign: "Relance" } });

    const after = await contactOf(email);
    expect(after).toMatchObject({ channel: "facebook", campaign: null, declared: false });
    const log = await passages(before.id);
    expect(log.map((metadata) => metadata.channel)).toEqual(["facebook", "instagram"]);
    expect(log[1]).toMatchObject({ campaign: "relance" });
  });

  it("contact existant SANS canal (importé, saisi) : reste « Non attribué » même après un passage par un quiz", async () => {
    const email = newEmail();
    const manual = await insertTestContact(a, { email });
    await pass({ email, utm: { source: "whatsapp" } });

    const row = await contactOf(email);
    expect(row).toMatchObject({ id: manual.id, channel: null, campaign: null, declared: false });
    expect((await passages(manual.id))[0]).toMatchObject({ channel: "whatsapp" });
  });

  it("`upsertContactInTx` sur un contact existant ignore `acquisition`, avec ou sans canal", async () => {
    const withChannel = await insertTestContact(a, { values: { acquisitionChannel: "linkedin" } });
    const without = await insertTestContact(a);
    for (const id of [withChannel.id, without.id]) {
      const [existing] = await db.select({ email: contacts.email }).from(contacts).where(eq(contacts.id, id));
      const data = contactApiSchema.parse({ email: existing?.email });
      const result = await db.transaction((tx) =>
        upsertContactInTx(tx, a.ctx(), data, { origin: "api" }, { channel: "tiktok", campaign: "x", isDeclared: true }),
      );
      expect(result).toMatchObject({ success: true, data: { id, created: false } });
    }
    expect((await contactOf(withChannel.email)).channel).toBe("linkedin");
    expect(await contactOf(without.email)).toMatchObject({ channel: null, campaign: null, declared: false });
  });

  it("course d'insertion : le premier gagne, le canal est celui de l'appel qui a créé le contact", async () => {
    const email = newEmail();
    const data = contactApiSchema.parse({ email });
    const run = (channel: AcquisitionChannel) =>
      db.transaction((tx) =>
        upsertContactInTx(tx, a.ctx(), data, { origin: "api" }, { channel, campaign: null, isDeclared: false }),
      );
    const [first, second] = await Promise.all([run("facebook"), run("youtube")]);
    if (!first.success || !second.success) throw new Error("upsert");
    expect([first.data.created, second.data.created].filter(Boolean)).toHaveLength(1);
    const winner = first.data.created ? "facebook" : "youtube";
    expect((await contactOf(email)).channel).toBe(winner);
  });
});

describe("POST /api/contacts et import : Non attribué", () => {
  it("le schéma de l'API refuse toute clé de canal (aucun canal usurpable)", () => {
    for (const key of [
      "acquisitionChannel",
      "acquisition",
      "channel",
      "acquisitionCampaign",
      "isAcquisitionDeclared",
    ]) {
      expect(contactApiSchema.safeParse({ email: newEmail(), [key]: "facebook" }).success, key).toBe(false);
    }
  });

  it("upsertContactByEmail (enveloppe de la route) : contact créé sans canal", async () => {
    const email = newEmail();
    const result = await upsertContactByEmail(a.ctx(), contactApiSchema.parse({ email }));
    expect(result).toMatchObject({ success: true, data: { created: true } });
    expect(await contactOf(email)).toMatchObject({ channel: null, campaign: null, declared: false });
  });

  it("import par lots : contacts créés sans canal, même si une ligne tente d'en fournir un", async () => {
    const started = await startContactImport(a.ctx(), { fileName: "c.csv" });
    if (!started.success) throw new Error("import");
    const email = newEmail();
    const report = await importContactsBatch(a.ctx(), {
      sourceId: started.data.sourceId,
      rows: [{ line: 1, email, acquisitionChannel: "facebook", channel: "facebook" }],
    });
    expect(report).toMatchObject({ success: true, data: { created: 1 } });
    expect(await contactOf(email)).toMatchObject({ channel: null, campaign: null, declared: false });
  });
});
