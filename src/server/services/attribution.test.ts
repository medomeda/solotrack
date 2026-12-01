// Statistiques d'attribution (ADR 007 §5) — base blm_test : canaux, périodes et bornes de jours civils de Paris,
// « Non attribué », cohérence avec getQuizStats, isolation entre workspaces.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, quizVisits } from "@/db/schema";
import { db } from "@/lib/db";
import { type DashboardPeriod, parseDashboardPeriod, todayInParis } from "@/server/schemas/dashboard-period";
import { publicQuizEventSchema } from "@/server/schemas/public-quiz";
import { getAttributionStats, getFirstAttributionDay } from "@/server/services/attribution";
import {
  completeQuizSubmission,
  type PublishedQuiz,
  recordQuizVisit,
  resolvePublishedQuiz,
  startQuizSubmission,
} from "@/server/services/public-quiz";
import { getQuizStats } from "@/server/services/quiz-stats";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
import { ageSubmission, createPublishedQuiz, newSessionId, type QuizFixture } from "@/test/quiz-fixtures";

let a: TestWorkspace;
let b: TestWorkspace;
let quizA: PublishedQuiz;
let fixtureA: QuizFixture;

beforeEach(async () => {
  a = await createTestWorkspace("att-a");
  b = await createTestWorkspace("att-b");
  const published = await createPublishedQuiz(a);
  fixtureA = published.fixture;
  quizA = await resolved(published.slug);
});
afterEach(cleanup);

async function resolved(slug: string): Promise<PublishedQuiz> {
  const quiz = await resolvePublishedQuiz(slug);
  if (!quiz) throw new Error("fixture");
  return quiz;
}

type Traffic = { utm?: { source?: string; medium?: string }; referrer?: string };

const today = () => parseDashboardPeriod({}, todayInParis());
const periodOf = (from: string, to: string): DashboardPeriod =>
  parseDashboardPeriod({ periode: "perso", du: from, au: to }, "2030-01-01");

async function visit(quiz: PublishedQuiz, traffic: Traffic = {}) {
  const sessionId = newSessionId();
  await recordQuizVisit(quiz, { type: "visit", sessionId, ...traffic });
  return sessionId;
}

/** Visite + démarrage + fin avec capture (mode « avant le résultat ») : un passage complet. */
async function fullPass(quiz: PublishedQuiz, fixture: QuizFixture, traffic: Traffic = {}) {
  const sessionId = await visit(quiz, traffic);
  await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id, ...traffic });
  await ageSubmission(quiz.quizId, sessionId);
  const event = publicQuizEventSchema.parse({
    type: "complete",
    sessionId,
    answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a],
    contact: { email: `att-${uniqueSuffix()}@test.invalid`, consent: false },
  });
  if (event.type !== "complete") throw new Error("type");
  const outcome = await completeQuizSubmission(quiz, event);
  if (!outcome.ok) throw new Error(`passage refusé : ${outcome.reason}`);
}

const ZERO = { visits: 0, starts: 0, completions: 0, captures: 0, newContacts: 0, clients: 0 };

describe("getAttributionStats : lignes et totaux", () => {
  it("workspace vide : aucune ligne, total à zéro", async () => {
    expect(await getAttributionStats(a.ctx(), today())).toEqual({ rows: [], total: ZERO });
  });

  it("un parcours connu : passages par canal observé, nouveaux contacts et clients par premier canal, « Non attribué »", async () => {
    await fullPass(quizA, fixtureA, { utm: { source: "fb" } }); // facebook : 1 passage complet, 1 contact
    await fullPass(quizA, fixtureA, { referrer: "https://l.instagram.com/x" }); // instagram
    await visit(quizA, { utm: { source: "Facebook" } }); // 2e visite facebook, sans suite
    await visit(quizA); // lien direct
    // Le contact Facebook devient client ; un contact saisi à la main (élève) est « Non attribué »
    await db.update(contacts).set({ type: "client" }).where(eq(contacts.acquisitionChannel, "facebook"));
    await insertTestContact(a, { values: { type: "student" } });
    await insertTestContact(a);

    const { rows, total } = await getAttributionStats(a.ctx(), today());
    expect(rows).toEqual([
      { channel: null, ...ZERO, newContacts: 2, clients: 1 },
      { channel: "facebook", visits: 2, starts: 1, completions: 1, captures: 1, newContacts: 1, clients: 1 },
      { channel: "instagram", visits: 1, starts: 1, completions: 1, captures: 1, newContacts: 1, clients: 0 },
      { channel: "direct", ...ZERO, visits: 1 },
    ]);
    expect(total).toEqual({ visits: 4, starts: 2, completions: 2, captures: 2, newContacts: 4, clients: 2 });
  });

  it("les graphies d'un même canal sont regroupées (fb, Facebook, l.facebook.com), jamais une ligne par valeur brute", async () => {
    await visit(quizA, { utm: { source: "fb" } });
    await visit(quizA, { utm: { source: "FACEBOOK" } });
    await visit(quizA, { referrer: "https://l.facebook.com/" });
    await visit(quizA, { utm: { source: "inconnu-1" } });
    await visit(quizA, { utm: { source: "inconnu-2" } });
    const { rows } = await getAttributionStats(a.ctx(), today());
    expect(rows).toEqual([
      { channel: "facebook", ...ZERO, visits: 3 },
      { channel: "other", ...ZERO, visits: 2 },
    ]);
  });

  it("un contact existant qui repasse compte dans les passages du canal du passage, pas dans « nouveaux contacts »", async () => {
    await fullPass(quizA, fixtureA, { utm: { source: "facebook" } });
    // 2e passage par un autre canal avec un e-mail déjà connu : on réutilise l'e-mail du premier contact
    const [first] = await db
      .select({ email: contacts.email })
      .from(contacts)
      .where(eq(contacts.workspaceId, a.workspaceId));
    const sessionId = await visit(quizA, { utm: { source: "instagram" } });
    await startQuizSubmission(quizA, {
      type: "start",
      sessionId,
      renderedVersionId: quizA.version.id,
      utm: { source: "instagram" },
    });
    await ageSubmission(quizA.quizId, sessionId);
    const event = publicQuizEventSchema.parse({
      type: "complete",
      sessionId,
      answerIds: [fixtureA.answers[0]?.a, fixtureA.answers[1]?.a],
      contact: { email: first?.email, consent: false },
    });
    if (event.type !== "complete") throw new Error("type");
    expect((await completeQuizSubmission(quizA, event)).ok).toBe(true);

    const { rows } = await getAttributionStats(a.ctx(), today());
    expect(rows.find((row) => row.channel === "instagram")).toMatchObject({
      completions: 1,
      captures: 1,
      newContacts: 0,
    });
    expect(rows.find((row) => row.channel === "facebook")).toMatchObject({ completions: 1, newContacts: 1 });
  });
});

describe("getAttributionStats : période et jours civils de Paris", () => {
  /** Date d'un instant UTC pour une visite : `created_at` reculé/avancé à la valeur voulue. */
  async function visitAt(iso: string, source: string) {
    const sessionId = await visit(quizA, { utm: { source } });
    await db
      .update(quizVisits)
      .set({ createdAt: new Date(iso) })
      .where(eq(quizVisits.sessionId, sessionId));
  }

  it("hiver (UTC+1) : le jour 15 mars couvre [14 mars 23:00Z, 15 mars 23:00Z[", async () => {
    await visitAt("2026-03-14T22:59:59Z", "fb"); // 14 mars 23:59:59 à Paris : avant
    await visitAt("2026-03-14T23:00:00Z", "fb"); // 15 mars 00:00:00 : premier instant
    await visitAt("2026-03-15T22:59:59Z", "fb"); // 15 mars 23:59:59 : dernier instant
    await visitAt("2026-03-15T23:00:00Z", "fb"); // 16 mars 00:00:00 : après
    const day = await getAttributionStats(a.ctx(), periodOf("2026-03-15", "2026-03-15"));
    expect(day.total.visits).toBe(2);
    const two = await getAttributionStats(a.ctx(), periodOf("2026-03-15", "2026-03-16"));
    expect(two.total.visits).toBe(3);
  });

  it("été (UTC+2) : le jour 15 juillet couvre [14 juillet 22:00Z, 15 juillet 22:00Z[", async () => {
    await visitAt("2026-07-14T21:59:59Z", "fb");
    await visitAt("2026-07-14T22:00:00Z", "fb");
    await visitAt("2026-07-15T21:59:59Z", "fb");
    await visitAt("2026-07-15T22:00:00Z", "fb");
    const day = await getAttributionStats(a.ctx(), periodOf("2026-07-15", "2026-07-15"));
    expect(day.total.visits).toBe(2);
  });

  it("changements d'heure : le 29 mars 2026 (23 h) et le 25 octobre 2026 (25 h) couvrent exactement leur jour civil", async () => {
    // 29 mars : minuit Paris = 28 mars 23:00Z ; passage à l'heure d'été à 02:00 -> fin du jour = 29 mars 22:00Z
    await visitAt("2026-03-28T22:59:59Z", "fb");
    await visitAt("2026-03-28T23:00:00Z", "fb");
    await visitAt("2026-03-29T21:59:59Z", "fb");
    await visitAt("2026-03-29T22:00:00Z", "fb");
    expect((await getAttributionStats(a.ctx(), periodOf("2026-03-29", "2026-03-29"))).total.visits).toBe(2);
    // 25 octobre : minuit Paris = 24 octobre 22:00Z ; retour à l'heure d'hiver -> fin du jour = 25 octobre 23:00Z
    await visitAt("2026-10-24T21:59:59Z", "ig");
    await visitAt("2026-10-24T22:00:00Z", "ig");
    await visitAt("2026-10-25T22:59:59Z", "ig");
    await visitAt("2026-10-25T23:00:00Z", "ig");
    expect((await getAttributionStats(a.ctx(), periodOf("2026-10-25", "2026-10-25"))).total.visits).toBe(2);
  });

  it("« Tout » démarre au premier signe d'activité (visite ou contact), pas au seul premier contact", async () => {
    expect(await getFirstAttributionDay(a.ctx())).toBeNull();
    await visitAt("2026-03-14T22:59:59Z", "fb"); // 14 mars 23:59 à Paris
    expect(await getFirstAttributionDay(a.ctx())).toBe("2026-03-14");
    await insertTestContact(a, { createdAt: new Date("2026-03-20T10:00:00Z") });
    expect(await getFirstAttributionDay(a.ctx())).toBe("2026-03-14");
    await insertTestContact(a, { createdAt: new Date("2026-02-01T10:00:00Z") });
    expect(await getFirstAttributionDay(a.ctx())).toBe("2026-02-01");
    // Autre workspace : jamais pris en compte
    expect(await getFirstAttributionDay(b.ctx())).toBeNull();
    const tout = parseDashboardPeriod({ periode: "tout" }, todayInParis(), await getFirstAttributionDay(a.ctx()));
    expect((await getAttributionStats(a.ctx(), tout)).total.visits).toBe(1);
  });

  it("contacts : mêmes bornes sur created_at", async () => {
    const at = (iso: string) =>
      insertTestContact(a, { createdAt: new Date(iso), values: { acquisitionChannel: "whatsapp" } });
    await at("2026-03-14T22:59:59Z");
    await at("2026-03-14T23:00:00Z");
    await at("2026-03-15T22:59:59Z");
    await at("2026-03-15T23:00:00Z");
    const day = await getAttributionStats(a.ctx(), periodOf("2026-03-15", "2026-03-15"));
    expect(day.rows).toEqual([{ channel: "whatsapp", ...ZERO, newContacts: 2 }]);
  });

  it("une période sans donnée est vide ; « Tout » et les périodes préréglées couvrent aujourd'hui", async () => {
    await fullPass(quizA, fixtureA, { utm: { source: "facebook" } });
    expect((await getAttributionStats(a.ctx(), periodOf("2020-01-01", "2020-01-31"))).rows).toEqual([]);
    for (const periode of ["7j", "30j", "12m"]) {
      const stats = await getAttributionStats(a.ctx(), parseDashboardPeriod({ periode }, todayInParis()));
      expect(stats.total.visits, periode).toBe(1);
    }
  });
});

describe("getAttributionStats : cohérence avec getQuizStats", () => {
  it("sur une période explicite, la somme des lignes égale la somme des statistiques de chaque quiz du workspace", async () => {
    const second = await createPublishedQuiz(a);
    const quizA2 = await resolved(second.slug);

    await fullPass(quizA, fixtureA, { utm: { source: "facebook" } });
    await fullPass(quizA, fixtureA, { referrer: "https://www.google.fr/" });
    await fullPass(quizA2, second.fixture, { utm: { source: "fb" } });
    await fullPass(quizA2, second.fixture);
    await visit(quizA, { utm: { source: "newsletter" } });
    await visit(quizA2, { utm: { source: "inconnu" } });
    await visit(quizA2);

    const from = new Date(Date.now() - 3_600_000);
    const stats = await Promise.all(
      [quizA.quizId, quizA2.quizId].map((quizId) => getQuizStats(a.ctx(), { quizId, from })),
    );
    const quizTotals = { visits: 0, starts: 0, completions: 0, captures: 0 };
    const byChannel = new Map<string, typeof quizTotals>();
    for (const result of stats) {
      if (!result.success) throw new Error("stats");
      for (const key of Object.keys(quizTotals) as (keyof typeof quizTotals)[]) quizTotals[key] += result.data[key];
      for (const row of result.data.traffic) {
        const entry = byChannel.get(row.channel) ?? { visits: 0, starts: 0, completions: 0, captures: 0 };
        entry.visits += row.visits;
        entry.completions += row.completions;
        entry.captures += row.captures;
        byChannel.set(row.channel, entry);
      }
    }

    const { rows, total } = await getAttributionStats(a.ctx(), today());
    expect({
      visits: total.visits,
      starts: total.starts,
      completions: total.completions,
      captures: total.captures,
    }).toEqual(quizTotals);
    expect(quizTotals).toEqual({ visits: 7, starts: 4, completions: 4, captures: 4 });
    for (const row of rows.filter((r) => r.channel !== null)) {
      const quizRow = byChannel.get(row.channel as string);
      expect(row.visits, String(row.channel)).toBe(quizRow?.visits ?? 0);
      expect(row.completions, String(row.channel)).toBe(quizRow?.completions ?? 0);
      expect(row.captures, String(row.channel)).toBe(quizRow?.captures ?? 0);
    }
    expect(rows.map((row) => row.channel).sort()).toEqual(["direct", "email", "facebook", "other", "search"]);
  });

  it("le bloc « Origine du trafic » d'un quiz parle en canaux", async () => {
    await fullPass(quizA, fixtureA, { utm: { source: "fb" } });
    const result = await getQuizStats(a.ctx(), { quizId: quizA.quizId, from: new Date(Date.now() - 3_600_000) });
    expect(result.success && result.data.traffic).toEqual([
      { channel: "facebook", label: "Facebook", visits: 1, completions: 1, captures: 1 },
    ]);
  });
});

describe("getAttributionStats : isolation entre workspaces", () => {
  it("rien du workspace B (passages, contacts, canaux) dans le tableau de A, et réciproquement", async () => {
    const publishedB = await createPublishedQuiz(b);
    const quizB = await resolved(publishedB.slug);
    await fullPass(quizB, publishedB.fixture, { utm: { source: "tiktok" } });
    await visit(quizB, { utm: { source: "linkedin" } });
    await insertTestContact(b, { values: { acquisitionChannel: "youtube" } });

    await fullPass(quizA, fixtureA, { utm: { source: "facebook" } });

    const statsA = await getAttributionStats(a.ctx(), today());
    expect(statsA.rows.map((row) => row.channel)).toEqual(["facebook"]);
    expect(statsA.total).toEqual({ visits: 1, starts: 1, completions: 1, captures: 1, newContacts: 1, clients: 0 });

    const statsB = await getAttributionStats(b.ctx("viewer"), today());
    expect(statsB.rows.map((row) => row.channel).sort()).toEqual(["linkedin", "tiktok", "youtube"]);
    expect(statsB.total).toMatchObject({ visits: 2, newContacts: 2 });
  });
});
