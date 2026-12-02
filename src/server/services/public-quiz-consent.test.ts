// Porte du texte de consentement du quiz (ADR 008 §3) et consentement de POST /api/contacts / import : base blm_test.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, emailSettings, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { contactApiSchema } from "@/server/schemas/contacts-api";
import { type PublicCompleteEvent, publicQuizEventSchema } from "@/server/schemas/public-quiz";
import { withdrawConsentInTx } from "@/server/services/consent";
import { upsertContactByEmail } from "@/server/services/contacts";
import { completeQuizSubmission, resolvePublishedQuiz, startQuizSubmission } from "@/server/services/public-quiz";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
import { ageSubmission, createPublishedQuiz, newSessionId, type QuizFixture } from "@/test/quiz-fixtures";

let a: TestWorkspace;
let quizId: string;
let slug: string;
let fixture: QuizFixture;

beforeEach(async () => {
  a = await createTestWorkspace("gate");
  ({ quizId, slug, fixture } = await createPublishedQuiz(a, `Talent ${uniqueSuffix()}`));
});
afterEach(cleanup);

async function pass(email: string, consent: boolean) {
  const quiz = await resolvePublishedQuiz(slug);
  if (!quiz) throw new Error("quiz non publié");
  const sessionId = newSessionId();
  await startQuizSubmission(quiz, { type: "start", sessionId, renderedVersionId: quiz.version.id });
  await ageSubmission(quizId, sessionId);
  const event = publicQuizEventSchema.parse({
    type: "complete",
    sessionId,
    answerIds: [fixture.answers[0]?.a, fixture.answers[1]?.a],
    contact: { email, consent },
  }) as PublicCompleteEvent;
  const outcome = await completeQuizSubmission(quiz, event);
  expect(outcome.ok).toBe(true);
}
const contactOf = async (email: string) => (await db.select().from(contacts).where(eq(contacts.email, email)))[0];
const consentActivities = async (id: string) =>
  (await db.select().from(interactions).where(eq(interactions.contactId, id))).filter(
    (x) => x.type === "consent_recorded",
  );
const newEmail = () => `gate-${uniqueSuffix()}@test.invalid`;
const reviewedAt = (date: Date) =>
  db.insert(emailSettings).values({ workspaceId: a.workspaceId, quizConsentReviewedAt: date });

describe("porte du texte de consentement du quiz", () => {
  it("texte jamais revu : preuve écrite, statut inconnu, Activité gated", async () => {
    const email = newEmail();
    await pass(email, true);
    const contact = await contactOf(email);
    expect(contact).toMatchObject({ consentStatus: "unknown", consentTextVersion: 1 });
    expect(contact?.consentSource).toMatch(/^Quiz : /);
    expect((await consentActivities(contact?.id as string))[0]?.metadata).toMatchObject({
      method: "quiz",
      gated: true,
    });
  });

  it("revue postérieure à la publication du quiz : toujours fermée", async () => {
    await reviewedAt(new Date(Date.now() + 60_000));
    const email = newEmail();
    await pass(email, true);
    expect((await contactOf(email))?.consentStatus).toBe("unknown");
  });

  it("version publiée APRÈS la revue : consentement valide, version du texte tracée", async () => {
    await reviewedAt(new Date(Date.now() - 3_600_000));
    const email = newEmail();
    await pass(email, true);
    const contact = await contactOf(email);
    expect(contact).toMatchObject({ consentStatus: "granted", consentTextVersion: 1 });
    const [activity] = await consentActivities(contact?.id as string);
    expect(activity?.metadata).toMatchObject({ method: "quiz", textVersion: 1 });
    expect(activity?.metadata).not.toHaveProperty("gated");
  });

  it("case décochée : aucun consentement, aucune Activité de consentement", async () => {
    await reviewedAt(new Date(Date.now() - 3_600_000));
    const email = newEmail();
    await pass(email, false);
    const contact = await contactOf(email);
    expect(contact).toMatchObject({ consentStatus: "unknown", consentAt: null });
    expect(await consentActivities(contact?.id as string)).toHaveLength(0);
  });

  it("Désinscrit : une case décochée ne réabonne jamais ; une case cochée sous texte revu le peut", async () => {
    await reviewedAt(new Date(Date.now() - 3_600_000));
    const { id, email } = await insertTestContact(a);
    await db.transaction((tx) => withdrawConsentInTx(tx, a.workspaceId, id, "link"));
    await pass(email, false);
    expect((await contactOf(email))?.consentStatus).toBe("withdrawn");
    await new Promise((resolve) => setTimeout(resolve, 20));
    await pass(email, true);
    expect((await contactOf(email))?.consentStatus).toBe("granted");
  });

  it("Désinscrit et texte NON revu : reste désinscrit (la porte est fermée)", async () => {
    const { id, email } = await insertTestContact(a);
    await db.transaction((tx) => withdrawConsentInTx(tx, a.workspaceId, id, "link"));
    await pass(email, true);
    expect((await contactOf(email))?.consentStatus).toBe("withdrawn");
  });
});

describe("POST /api/contacts et import : aucun consentement valide sans preuve", () => {
  const parse = (input: unknown) => contactApiSchema.parse(input);

  it("date ET source : valide ; date seule ou source seule : inchangé (inconnu)", async () => {
    const full = `api-${uniqueSuffix()}@test.invalid`;
    const dateOnly = `api-${uniqueSuffix()}@test.invalid`;
    const sourceOnly = `api-${uniqueSuffix()}@test.invalid`;
    await upsertContactByEmail(
      a.ctx(),
      parse({ email: full, consentAt: "2026-03-01T00:00:00Z", consentSource: "Site" }),
    );
    await upsertContactByEmail(a.ctx(), parse({ email: dateOnly, consentAt: "2026-03-01T00:00:00Z" }));
    await upsertContactByEmail(a.ctx(), parse({ email: sourceOnly, consentSource: "Site" }));
    expect(await contactOf(full)).toMatchObject({ consentStatus: "granted", consentSource: "Site" });
    expect(await contactOf(dateOnly)).toMatchObject({ consentStatus: "unknown", consentAt: null });
    expect(await contactOf(sourceOnly)).toMatchObject({ consentStatus: "unknown", consentSource: null });
  });

  it("date de consentement dans le futur : refusée par le schéma", () => {
    const future = new Date(Date.now() + 86_400_000).toISOString();
    expect(contactApiSchema.safeParse({ email: "a@b.fr", consentAt: future, consentSource: "x" }).success).toBe(false);
  });

  it("Désinscrit : l'API ne le remet JAMAIS à valide, même avec une date postérieure au retrait (PRD §4.5)", async () => {
    const { id, email } = await insertTestContact(a);
    await db.transaction((tx) => withdrawConsentInTx(tx, a.workspaceId, id, "link"));
    await upsertContactByEmail(a.ctx(), parse({ email, consentAt: "2026-01-01T00:00:00Z", consentSource: "Ancien" }));
    expect((await contactOf(email))?.consentStatus).toBe("withdrawn");
    const later = new Date(Date.now() + 1000).toISOString();
    await upsertContactByEmail(a.ctx(), parse({ email, consentAt: later, consentSource: "Nouveau" }));
    // Seul un nouveau consentement explicite du contact (case cochée d'un quiz) ou « Se réabonner » le remet à valide
    const row = await contactOf(email);
    expect(row?.consentStatus).toBe("withdrawn");
    expect(row?.consentWithdrawnReason).toBe("link");
  });
});
