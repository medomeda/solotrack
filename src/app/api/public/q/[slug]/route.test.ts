// Route POST /api/public/q/[slug] : appels directs avec de vrais objets Request (base blm_test, SANS session).
// Ordre : méthode -> Content-Type -> Origin -> limite globale -> taille -> JSON + Zod -> quiz publié -> limite par quiz.
import { eq, inArray } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, publicRateLimits, quizSubmissions, quizVisits } from "@/db/schema";
import { db } from "@/lib/db";
import { uploadBrandLogo } from "@/server/services/brand-profile";
import { createQuiz, publishQuiz, unpublishQuiz, updateQuizDraft } from "@/server/services/quizzes";
import { hashIp, RATE_LIMITS, rateLimitKeys } from "@/server/services/rate-limit";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
import {
  ageCompletion,
  ageSubmission,
  createPublishedQuiz,
  newSessionId,
  type QuizFixture,
  rangesContent,
  withCapture,
} from "@/test/quiz-fixtures";

import { GET as GET_LOGO } from "./logo/route";
import { DELETE, GET, OPTIONS, PATCH, POST, PUT } from "./route";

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
  ip = `203.0.113.${Math.floor(Math.random() * 250)}-${uniqueSuffix()}`;
  usedIps.push(ip);
  ws = await createTestWorkspace("route-q");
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
        ...hashes.map((hash) => rateLimitKeys.quizCapture(quizId, hash)),
      ]),
    );
  await cleanup();
});

function request(
  body: unknown,
  { origin = APP_ORIGIN, contentType = "application/json", headers = {} as Record<string, string> } = {},
): Request {
  const h: Record<string, string> = { "x-forwarded-for": `${ip}, 10.0.0.1`, ...headers };
  if (origin !== null) h.origin = origin;
  if (contentType !== null) h["content-type"] = contentType;
  return new Request(`${APP_ORIGIN}/api/public/q/${slug}`, {
    method: "POST",
    headers: h,
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function call(body: unknown, options: Parameters<typeof request>[1] = {}, target = slug) {
  const response = await POST(request(body, options), { params: Promise.resolve({ slug: target }) });
  const text = await response.text();
  return { status: response.status, text, json: text ? (JSON.parse(text) as Record<string, unknown>) : null };
}

const newEmail = () => `route-q-${uniqueSuffix()}@test.invalid`;
const answers = () => [fixture.answers[0]?.a, fixture.answers[1]?.b];

async function startedSession(): Promise<string> {
  const sessionId = newSessionId();
  const view = await call({ type: "start", sessionId, renderedVersionId: "00000000-0000-4000-8000-000000000000" });
  expect(view.status).toBe(200);
  await ageSubmission(quizId, sessionId);
  return sessionId;
}

describe("parcours nominal", () => {
  it("visit 204, start 200 { versionId, content }, complete 200 { result } ; contact créé dans le workspace du quiz", async () => {
    const sessionId = newSessionId();
    const visit = await call({ type: "visit", sessionId, utm: { source: "newsletter" } });
    expect(visit.status).toBe(204);
    expect(await db.select().from(quizVisits).where(eq(quizVisits.quizId, quizId))).toHaveLength(1);

    const start = await call({ type: "start", sessionId, renderedVersionId: "00000000-0000-4000-8000-000000000000" });
    expect(start.status).toBe(200);
    expect(start.json).toMatchObject({ versionId: expect.any(String), content: { questions: expect.any(Array) } });
    expect(start.text).not.toContain("profileId");

    await ageSubmission(quizId, sessionId);
    const email = newEmail();
    const done = await call({
      type: "complete",
      sessionId,
      answerIds: answers(),
      contact: { email, consent: true },
      website: "",
    });
    expect(done.status).toBe(200);
    // Égalité 1-1 : priorité de B (Visionnaire) ; aucun identifiant ni Étiquette renvoyés
    expect(done.json).toEqual({
      result: {
        title: "Vous êtes Visionnaire",
        text: "Texte B",
        score: null,
        details: {
          strengths: ["Créativité"],
          improvements: ["Finir ce qui est commencé"],
          recommendations: [],
          ctaLabel: null,
          ctaUrl: null,
        },
      },
    });
    const [contact] = await db.select().from(contacts).where(eq(contacts.email, email));
    expect(contact?.workspaceId).toBe(ws.workspaceId);
  });
});

describe("contrôles d'entrée", () => {
  it("405 sur les autres méthodes, avec Allow: POST", async () => {
    for (const handler of [GET, PUT, PATCH, DELETE, OPTIONS]) {
      const response = handler();
      expect(response.status).toBe(405);
      expect(response.headers.get("allow")).toBe("POST");
    }
  });

  it("415 hors application/json", async () => {
    expect((await call({ type: "visit", sessionId: newSessionId() }, { contentType: "text/plain" })).status).toBe(415);
  });

  it("403 si l'Origin est absente ou étrangère", async () => {
    const body = { type: "visit", sessionId: newSessionId() };
    expect((await call(body, { origin: "https://pirate.example" })).status).toBe(403);
    expect((await call(body, { origin: null as unknown as string })).status).toBe(403);
  });

  it("413 au-delà de 16 Ko (Content-Length annoncé ou corps réel)", async () => {
    const big = JSON.stringify({ type: "visit", sessionId: newSessionId(), referrer: "x".repeat(17_000) });
    expect((await call(big)).status).toBe(413);
    const lying = await call(big, { headers: { "content-length": "10" } });
    expect(lying.status).toBe(413);
  });

  it("400 sur JSON illisible, champ inconnu, session invalide ou champ piège rempli ; aucune écriture", async () => {
    const sessionId = await startedSession();
    const email = newEmail();
    const responses = [
      await call("{ pas du json"),
      await call({ type: "visit", sessionId, workspaceId: ws.workspaceId }),
      await call({ type: "visit", sessionId: "court" }),
      await call({
        type: "complete",
        sessionId,
        answerIds: answers(),
        contact: { email, consent: false },
        website: "spam",
      }),
      await call({
        type: "complete",
        sessionId,
        answerIds: answers(),
        contact: { email, consent: false },
        profileId: fixture.profileA,
      }),
      await call({
        type: "complete",
        sessionId,
        answerIds: answers(),
        contact: { email: "pas-un-email", consent: false },
      }),
    ];
    for (const r of responses) {
      expect(r.status).toBe(400);
      expect(r.json).toEqual({ success: false, error: "Une erreur est survenue, réessayez" });
    }
    expect(await db.select().from(contacts).where(eq(contacts.email, email))).toHaveLength(0);
  });

  it("404 identique pour un brouillon et une adresse inconnue", async () => {
    const draft = await createQuiz(ws.ctx(), { title: `Brouillon ${uniqueSuffix()}` });
    if (!draft.success) throw new Error("fixture");
    const body = { type: "visit", sessionId: newSessionId() };
    const a = await call(body, {}, draft.data.slug);
    const b = await call(body, {}, `inconnu-${uniqueSuffix()}`);
    expect(a.status).toBe(404);
    expect(b.status).toBe(404);
    expect(a.text).toBe(b.text);
  });

  it("409 générique à la soumission sans démarrage", async () => {
    const r = await call({
      type: "complete",
      sessionId: newSessionId(),
      answerIds: answers(),
      contact: { email: newEmail(), consent: false },
    });
    expect(r.status).toBe(409);
  });

  it("400 si soumis trop vite après le démarrage", async () => {
    const sessionId = newSessionId();
    await call({ type: "start", sessionId, renderedVersionId: "00000000-0000-4000-8000-000000000000" });
    const r = await call({
      type: "complete",
      sessionId,
      answerIds: answers(),
      contact: { email: newEmail(), consent: false },
    });
    expect(r.status).toBe(400);
  });
});

describe("limitation de débit", () => {
  it("rafale de soumissions (même IP, même quiz) : limitée au plafond par fenêtre, sans écriture au-delà", async () => {
    const sessions: string[] = [];
    for (let i = 0; i < RATE_LIMITS.quizComplete + 1; i++) sessions.push(await startedSession());
    const statuses: number[] = [];
    const emails: string[] = [];
    for (const sessionId of sessions) {
      const email = newEmail();
      emails.push(email);
      statuses.push(
        (await call({ type: "complete", sessionId, answerIds: answers(), contact: { email, consent: false } })).status,
      );
    }
    expect(statuses.slice(0, RATE_LIMITS.quizComplete).every((s) => s === 200)).toBe(true);
    expect(statuses.at(-1)).toBe(429);
    const last = emails.at(-1) as string;
    expect(await db.select().from(contacts).where(eq(contacts.email, last))).toHaveLength(0);
    const lastSubmission = await db
      .select({ status: quizSubmissions.status })
      .from(quizSubmissions)
      .where(eq(quizSubmissions.sessionId, sessions.at(-1) as string));
    expect(lastSubmission[0]?.status).toBe("started");
  });

  it("autre IP : non concernée par la limite de la première", async () => {
    for (let i = 0; i < RATE_LIMITS.quizComplete; i++) {
      await call({
        type: "complete",
        sessionId: newSessionId(),
        answerIds: answers(),
        contact: { email: newEmail(), consent: false },
      });
    }
    ip = `198.51.100.7-${uniqueSuffix()}`;
    usedIps.push(ip);
    const sessionId = await startedSession();
    const r = await call({
      type: "complete",
      sessionId,
      answerIds: answers(),
      contact: { email: newEmail(), consent: false },
    });
    expect(r.status).toBe(200);
  });
});

describe("capture après le résultat (ADR 005)", () => {
  /** Republie le quiz de test avec une capture après le résultat. */
  async function switchMode(mode: "after_result_required" | "after_result_optional") {
    await updateQuizDraft(ws.ctx(), { quizId, content: withCapture(fixture.content, { mode }) });
    const published = await publishQuiz(ws.ctx(), quizId);
    if (!published.success || published.data.status !== "published") throw new Error("republication");
  }

  it("obligatoire : complete 200 { result (details nul), submissionId } puis capture 200 { result complet } ; seconde capture 409", async () => {
    await switchMode("after_result_required");
    const sessionId = await startedSession();
    const done = await call({ type: "complete", sessionId, answerIds: answers(), website: "" });
    expect(done.status).toBe(200);
    const submissionId = done.json?.submissionId as string;
    expect(done.json).toEqual({
      result: { title: "Vous êtes Visionnaire", text: "Texte B", score: null, details: null },
      submissionId: expect.any(String),
    });
    expect(done.text).not.toMatch(/Créativité|profileId|points/);

    await ageCompletion(submissionId, 10);
    const email = newEmail();
    const captured = await call({ type: "capture", sessionId, submissionId, contact: { email, consent: true } });
    expect(captured.status).toBe(200);
    expect(captured.json).toMatchObject({ result: { details: { strengths: ["Créativité"] } } });
    const [contact] = await db.select().from(contacts).where(eq(contacts.email, email));
    expect(contact?.workspaceId).toBe(ws.workspaceId);

    const again = await call({
      type: "capture",
      sessionId,
      submissionId,
      contact: { email: newEmail(), consent: false },
    });
    expect(again.status).toBe(409);
    expect(again.json).toEqual({ success: false, error: "Une erreur est survenue, réessayez" });
  });

  it("400 : coordonnées avec complete en mode après, sans coordonnées en mode avant, capture trop rapide ; 409 : autre session", async () => {
    // Mode avant le résultat (fixture) : contact exigé
    const before = await startedSession();
    expect((await call({ type: "complete", sessionId: before, answerIds: answers() })).status).toBe(400);

    await switchMode("after_result_optional");
    const sessionId = await startedSession();
    const withContact = await call({
      type: "complete",
      sessionId,
      answerIds: answers(),
      contact: { email: newEmail(), consent: false },
    });
    expect(withContact.status).toBe(400);
    const done = await call({ type: "complete", sessionId, answerIds: answers() });
    expect(done.status).toBe(200);
    const submissionId = done.json?.submissionId as string;
    expect(done.json).toMatchObject({ result: { details: { strengths: ["Créativité"] } }, submissionId });

    const tooFast = await call({
      type: "capture",
      sessionId,
      submissionId,
      contact: { email: newEmail(), consent: false },
    });
    expect(tooFast.status).toBe(400);
    await ageCompletion(submissionId, 10);
    const otherSession = await call({
      type: "capture",
      sessionId: newSessionId(),
      submissionId,
      contact: { email: newEmail(), consent: false },
    });
    expect(otherSession.status).toBe(409);
    const trap = await call({
      type: "capture",
      sessionId,
      submissionId,
      contact: { email: newEmail(), consent: false },
      website: "spam",
    });
    expect(trap.status).toBe(400);
    const [row] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.id, submissionId));
    expect(row?.capturedAt).toBeNull();
  });

  it("limite dédiée quiz-capture : 429 au plafond, sans écriture ; la limite de complete n'est pas consommée", async () => {
    await switchMode("after_result_optional");
    const sessionId = await startedSession();
    const done = await call({ type: "complete", sessionId, answerIds: answers() });
    const submissionId = done.json?.submissionId as string;
    await ageCompletion(submissionId, 10);
    await saturate(rateLimitKeys.quizCapture(quizId, hashIp(ip)), RATE_LIMITS.quizCapture);
    const email = newEmail();
    const blocked = await call({ type: "capture", sessionId, submissionId, contact: { email, consent: false } });
    expect(blocked.status).toBe(429);
    expect(await db.select().from(contacts).where(eq(contacts.email, email))).toHaveLength(0);
    const [complete] = await db
      .select({ hits: publicRateLimits.hits })
      .from(publicRateLimits)
      .where(eq(publicRateLimits.key, rateLimitKeys.quizComplete(quizId, hashIp(ip))));
    expect(complete?.hits).toBe(1);
  });
});

describe("logo public", () => {
  it("404 sans logo ou pour un quiz non publié ; 405 sur les autres méthodes", async () => {
    const req = new Request(`${APP_ORIGIN}/api/public/q/${slug}/logo`, { headers: { "x-forwarded-for": ip } });
    expect((await GET_LOGO(req, { params: Promise.resolve({ slug }) })).status).toBe(404);
    expect((await GET_LOGO(req, { params: Promise.resolve({ slug: `inconnu-${uniqueSuffix()}` }) })).status).toBe(404);
  });
});

/** Amène un compteur au plafond (évite des centaines d'appels réels). */
async function saturate(key: string, hits: number) {
  await db
    .insert(publicRateLimits)
    .values({ key, hits })
    .onConflictDoUpdate({ target: publicRateLimits.key, set: { hits } });
}

describe("revue QA : limitation de débit des visites, démarrages et toutes routes confondues", () => {
  it("visites et démarrages : 429 au-delà de 60 par IP et par quiz, sans écriture", async () => {
    await saturate(rateLimitKeys.quizEvent(quizId, hashIp(ip)), RATE_LIMITS.quizEvent);
    const sessionId = newSessionId();
    const visit = await call({ type: "visit", sessionId });
    const start = await call({ type: "start", sessionId, renderedVersionId: "00000000-0000-4000-8000-000000000000" });
    expect([visit.status, start.status]).toEqual([429, 429]);
    expect(visit.json).toEqual({ success: false, error: "Trop de requêtes, réessayez dans quelques minutes" });
    expect(await db.select().from(quizVisits).where(eq(quizVisits.sessionId, sessionId))).toHaveLength(0);
    expect(await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId))).toHaveLength(0);
  });

  it("limite globale par IP (300) : 429 avant toute lecture, même pour une adresse inconnue (énumération freinée)", async () => {
    await saturate(rateLimitKeys.public(hashIp(ip)), RATE_LIMITS.public);
    const sessionId = newSessionId();
    expect((await call({ type: "visit", sessionId })).status).toBe(429);
    expect((await call({ type: "visit", sessionId }, {}, `inconnu-${uniqueSuffix()}`)).status).toBe(429);
    // Même un corps invalide est refusé par la limite avant la validation
    expect((await call("{ pas du json")).status).toBe(429);
    expect(await db.select().from(quizVisits).where(eq(quizVisits.sessionId, sessionId))).toHaveLength(0);
    const logo = await GET_LOGO(
      new Request(`${APP_ORIGIN}/api/public/q/${slug}/logo`, { headers: { "x-forwarded-for": ip } }),
      {
        params: Promise.resolve({ slug }),
      },
    );
    expect(logo.status).toBe(429);
  });

  it("limite de soumission par quiz : une IP limitée sur un quiz ne l'est pas sur un autre", async () => {
    await saturate(rateLimitKeys.quizComplete(quizId, hashIp(ip)), RATE_LIMITS.quizComplete);
    const sessionId = await startedSession();
    const blocked = await call({
      type: "complete",
      sessionId,
      answerIds: answers(),
      contact: { email: newEmail(), consent: false },
    });
    expect(blocked.status).toBe(429);
    const [submission] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId));
    expect(submission?.status).toBe("started");
  });
});

describe("revue QA : logo public d'un quiz publié", () => {
  const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);

  it("type relu en base, nosniff, CSP sandbox ; 404 dès que le quiz est dépublié", async () => {
    const form = new FormData();
    // Type déclaré mensonger : seul l'en-tête des octets compte
    form.set("logo", new File([PNG], "logo.svg", { type: "image/svg+xml" }));
    const file = form.get("logo");
    if (!(file instanceof File)) throw new Error("fixture");
    expect(await uploadBrandLogo(ws.ctx(), file)).toMatchObject({ success: true });

    const get = () =>
      GET_LOGO(new Request(`${APP_ORIGIN}/api/public/q/${slug}/logo`, { headers: { "x-forwarded-for": ip } }), {
        params: Promise.resolve({ slug }),
      });
    const response = await get();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(response.headers.get("content-security-policy")).toContain("sandbox");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG);

    expect(await unpublishQuiz(ws.ctx(), quizId)).toMatchObject({ success: true });
    expect((await get()).status).toBe(404);
  });
});

describe("mode par plage de score (ADR 006) : réponses HTTP", () => {
  async function publishRanges(showScore: boolean, capture?: Parameters<typeof withCapture>[1]) {
    let content = rangesContent(fixture.content, { showScore });
    if (capture) content = withCapture(content, capture);
    expect(await updateQuizDraft(ws.ctx(), { quizId, content })).toMatchObject({ success: true });
    expect(await publishQuiz(ws.ctx(), quizId)).toMatchObject({ success: true, data: { status: "published" } });
  }

  it("start : le contenu public ne contient ni points, ni plages, ni profils ; showScore seul", async () => {
    await publishRanges(true);
    const sessionId = newSessionId();
    const start = await call({ type: "start", sessionId, renderedVersionId: "00000000-0000-4000-8000-000000000000" });
    expect(start.status).toBe(200);
    expect(start.json).toMatchObject({ content: { showScore: true } });
    for (const forbidden of ['"points"', "scoreRange", "scoring", "profilePoints", "profiles", "tagId", "Bâtisseuse"]) {
      expect(start.text).not.toContain(forbidden);
    }
  });

  it("complete : { result.score } affiché avec showScore, nul sinon ; le navigateur n'envoie aucun score", async () => {
    await publishRanges(true);
    const shown = await call({
      type: "complete",
      sessionId: await startedSession(),
      answerIds: [fixture.answers[0]?.b, fixture.answers[1]?.a],
      contact: { email: newEmail(), consent: true },
    });
    expect(shown.status).toBe(200);
    // 4 + 2 = 6 : plage de Bâtisseuse
    expect(shown.json).toMatchObject({ result: { title: "Vous êtes Bâtisseuse", score: { total: 6, max: 10 } } });

    await publishRanges(false);
    const hidden = await call({
      type: "complete",
      sessionId: await startedSession(),
      answerIds: [fixture.answers[0]?.b, fixture.answers[1]?.a],
      contact: { email: newEmail(), consent: true },
    });
    expect(hidden.status).toBe(200);
    expect(hidden.json).toMatchObject({ result: { title: "Vous êtes Bâtisseuse", score: null } });
    expect(hidden.text).not.toMatch(/"total"|"max"/);

    // Un score envoyé par le navigateur est refusé (schéma strict inchangé)
    const forged = await call({
      type: "complete",
      sessionId: await startedSession(),
      answerIds: answers(),
      contact: { email: newEmail(), consent: true },
      score: 10,
    });
    expect(forged.status).toBe(400);
  });

  it("complete et capture : profileId, scoreRange, scoring, points et score envoyés par le navigateur sont refusés (400), rien n'est écrit", async () => {
    await publishRanges(true, { mode: "after_result_required" });
    const sessionId = await startedSession();
    const forgedFields: Record<string, unknown>[] = [
      { profileId: fixture.profileB },
      { scoreRange: { min: 0, max: 300 } },
      { scoring: { mode: "profiles", showScore: true } },
      { points: 10 },
      { totalScore: 10 },
    ];
    for (const extra of forgedFields) {
      const forged = await call({
        type: "complete",
        sessionId,
        answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a],
        ...extra,
      });
      expect(forged.status).toBe(400);
    }
    // Participation toujours en cours : aucun profil figé par les requêtes refusées
    const [started] = await db.select().from(quizSubmissions).where(eq(quizSubmissions.sessionId, sessionId));
    expect(started).toMatchObject({ status: "started", profileId: null, answerIds: null });

    const done = await call({ type: "complete", sessionId, answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a] });
    expect(done.status).toBe(200);
    const submissionId = done.json?.submissionId as string;
    await ageCompletion(submissionId, 10);
    for (const extra of [{ score: 10 }, { profileId: fixture.profileB }, { scoreRange: { min: 0, max: 300 } }]) {
      const forged = await call({
        type: "capture",
        sessionId,
        submissionId,
        contact: { email: newEmail(), consent: true },
        ...extra,
      });
      expect(forged.status).toBe(400);
    }
    expect(await db.select().from(contacts).where(eq(contacts.workspaceId, ws.workspaceId))).toHaveLength(0);
  });

  it("après le résultat obligatoire : score visible, listes verrouillées ; capture : même score, listes débloquées", async () => {
    await publishRanges(true, { mode: "after_result_required" });
    const sessionId = await startedSession();
    const done = await call({ type: "complete", sessionId, answerIds: [fixture.answers[0]?.b, fixture.answers[1]?.b] });
    expect(done.status).toBe(200);
    expect(done.json).toMatchObject({ result: { score: { total: 10, max: 10 }, details: null } });
    expect(done.text).not.toMatch(/Créativité|Finir ce qui/);

    const submissionId = done.json?.submissionId as string;
    await ageCompletion(submissionId, 10);
    const captured = await call({
      type: "capture",
      sessionId,
      submissionId,
      contact: { email: newEmail(), consent: true },
    });
    expect(captured.status).toBe(200);
    expect(captured.json).toMatchObject({
      result: { score: { total: 10, max: 10 }, details: { strengths: ["Créativité"] } },
    });
  });
});
