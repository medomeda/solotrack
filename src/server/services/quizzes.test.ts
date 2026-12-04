// Service des quiz (base blm_test) : brouillon, adresse, publication versionnée, cycle de vie, suppression, isolation.
import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, interactions, quizSubmissions, quizVersions, quizVisits, quizzes, sources } from "@/db/schema";
import { db } from "@/lib/db";
import { DEFAULT_CONSENT_LABEL } from "@/server/schemas/quiz-content";
import {
  archiveQuiz,
  cloneQuizContentWithNewIds,
  createQuiz,
  deleteQuiz,
  duplicateQuiz,
  getPublishIssues,
  getQuiz,
  getQuizDeletionImpact,
  isSlugTaken,
  listQuizzes,
  publishQuiz,
  restoreQuiz,
  unpublishQuiz,
  updateQuizDraft,
} from "@/server/services/quizzes";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
import { createPublishedQuiz, publishableContent, withCapture } from "@/test/quiz-fixtures";

import { randomUUID } from "node:crypto";

let a: TestWorkspace;
let b: TestWorkspace;

beforeEach(async () => {
  a = await createTestWorkspace("qa");
  b = await createTestWorkspace("qb");
});
afterEach(cleanup);

async function newDraft(ws: TestWorkspace, title = `Quiz ${uniqueSuffix()}`) {
  const created = await createQuiz(ws.ctx(), { title });
  if (!created.success) throw new Error("création échouée");
  return created.data;
}

const versionsOf = (quizId: string) => db.select().from(quizVersions).where(eq(quizVersions.quizId, quizId));

describe("création et adresse", () => {
  it("brouillon au contenu par défaut, adresse proposée depuis le titre", async () => {
    const suffix = uniqueSuffix();
    const quiz = await newDraft(a, `Talent Impact ${suffix}`);
    expect(quiz).toMatchObject({
      status: "draft",
      displayStatus: "draft",
      slug: `talent-impact-${suffix}`,
      hasUnpublishedChanges: false,
      isSlugLocked: false,
      latestVersion: null,
      completedCount: 0,
    });
    expect(quiz.content.capture.consentLabel).toBe(DEFAULT_CONSENT_LABEL);
  });

  it("adresse prise (même dans un autre workspace) : suffixe numérique", async () => {
    const title = `Collision ${uniqueSuffix()}`;
    const first = await newDraft(b, title);
    const second = await newDraft(a, title);
    expect(second.slug).toBe(`${first.slug}-2`);
    expect(await isSlugTaken(first.slug)).toBe(true);
    expect(await isSlugTaken(first.slug, { quizId: first.id, workspaceId: b.workspaceId })).toBe(false);
    // Exclusion refusée si l'id vient d'un autre workspace (ici A) : l'adresse reste prise
    expect(await isSlugTaken(first.slug, { quizId: first.id, workspaceId: a.workspaceId })).toBe(true);
  });

  it("titre vide : adresse « quiz… » valide", async () => {
    const quiz = await newDraft(a, "");
    expect(quiz.slug).toMatch(/^quiz(-\d+)?$/);
  });
});

describe("enregistrement automatique", () => {
  it("dernier écrit gagne ; adresse modifiable avant publication ; adresse prise refusée", async () => {
    const quiz = await newDraft(a);
    const other = await newDraft(b);
    const { content } = publishableContent(a.tagIds);
    const slug = `perso-${uniqueSuffix()}`;
    const first = await updateQuizDraft(a.ctx(), { quizId: quiz.id, title: "Premier", slug, content });
    expect(first).toMatchObject({ success: true, data: { slug, hasUnpublishedChanges: false } });
    await updateQuizDraft(a.ctx(), { quizId: quiz.id, title: "Second", content });
    expect((await getQuiz(a.ctx(), quiz.id))?.title).toBe("Second");

    const taken = await updateQuizDraft(a.ctx(), { quizId: quiz.id, slug: other.slug, content });
    expect(taken).toMatchObject({ success: false, code: "NAME_TAKEN", error: "Cette adresse est déjà prise" });
  });

  it("quiz publié modifié : modifications non publiées, lien public inchangé ; revenir au contenu publié les efface", async () => {
    const { quizId, slug, fixture } = await createPublishedQuiz(a);
    const changed = { ...fixture.content, introduction: "Nouvelle introduction" };
    const saved = await updateQuizDraft(a.ctx(), { quizId, content: changed });
    expect(saved).toMatchObject({ success: true, data: { hasUnpublishedChanges: true, slug } });
    expect((await versionsOf(quizId))[0]?.content).toMatchObject({ introduction: fixture.content.introduction });
    expect((await listQuizzes(a.ctx(), "active")).find((q) => q.id === quizId)?.hasUnpublishedChanges).toBe(true);

    const reverted = await updateQuizDraft(a.ctx(), { quizId, content: fixture.content });
    expect(reverted).toMatchObject({ success: true, data: { hasUnpublishedChanges: false } });
  });

  it("adresse figée après la première publication (même dépublié)", async () => {
    const { quizId, fixture } = await createPublishedQuiz(a);
    await unpublishQuiz(a.ctx(), quizId);
    const result = await updateQuizDraft(a.ctx(), {
      quizId,
      slug: `autre-${uniqueSuffix()}`,
      content: fixture.content,
    });
    expect(result).toMatchObject({ success: false, code: "VALIDATION" });
    expect((await getQuiz(a.ctx(), quizId))?.isSlugLocked).toBe(true);
  });

  it("quiz archivé : lecture seule (FORBIDDEN), publication refusée", async () => {
    const quiz = await newDraft(a);
    await archiveQuiz(a.ctx(), quiz.id);
    expect(await updateQuizDraft(a.ctx(), { quizId: quiz.id, content: quiz.content })).toMatchObject({
      code: "FORBIDDEN",
    });
    expect(await publishQuiz(a.ctx(), quiz.id)).toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("publication versionnée", () => {
  it("contrôles bloquants : rien n'est publié, problèmes rattachés à leur étape", async () => {
    const quiz = await newDraft(a, "");
    const result = await publishQuiz(a.ctx(), quiz.id);
    expect(result).toMatchObject({ success: true, data: { status: "blocked" } });
    if (!result.success || result.data.status !== "blocked") return;
    expect(result.data.issues.map((issue) => issue.step)).toEqual(["informations", "profils", "questions"]);
    expect(await versionsOf(quiz.id)).toHaveLength(0);
    expect((await getQuiz(a.ctx(), quiz.id))?.status).toBe("draft");
    expect(await getPublishIssues(a.ctx(), quiz.id)).toMatchObject({ success: true, data: result.data.issues });
  });

  it("Étiquette d'un autre workspace : PROFILE_TAG_MISSING (relue dans le workspace)", async () => {
    const quiz = await newDraft(a, "Titre");
    const { content } = publishableContent(b.tagIds);
    await updateQuizDraft(a.ctx(), { quizId: quiz.id, content });
    const result = await publishQuiz(a.ctx(), quiz.id);
    if (!result.success || result.data.status !== "blocked") throw new Error("devait être bloqué");
    expect(result.data.issues.filter((issue) => issue.code === "PROFILE_TAG_MISSING")).toHaveLength(2);
  });

  it("1re publication : version 1, consentement v1, Origine « Quiz : <titre> » créée", async () => {
    const title = `Talent ${uniqueSuffix()}`;
    const { quizId } = await createPublishedQuiz(a, title);
    const versions = await versionsOf(quizId);
    expect(versions).toHaveLength(1);
    expect(versions[0]).toMatchObject({ versionNumber: 1, consentVersion: 1, title, publishedBy: a.userId });

    const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, quizId));
    expect(quiz).toMatchObject({ status: "published", hasUnpublishedChanges: false });
    expect(quiz?.firstPublishedAt).toBeInstanceOf(Date);
    const [source] = await db
      .select()
      .from(sources)
      .where(eq(sources.id, quiz?.sourceId as string));
    expect(source).toMatchObject({ workspaceId: a.workspaceId, type: "quiz", name: `Quiz : ${title}` });
  });

  it("republier sans changement : aucune version ; avec changement : version 2 ; libellé changé : consentement +1", async () => {
    const { quizId, fixture } = await createPublishedQuiz(a);
    const again = await publishQuiz(a.ctx(), quizId);
    expect(again).toMatchObject({
      success: true,
      data: { status: "published", versionNumber: 1, versionCreated: false },
    });

    await updateQuizDraft(a.ctx(), { quizId, content: { ...fixture.content, introduction: "Autre" } });
    const v2 = await publishQuiz(a.ctx(), quizId);
    expect(v2).toMatchObject({ success: true, data: { versionNumber: 2, versionCreated: true } });

    await updateQuizDraft(a.ctx(), {
      quizId,
      content: { ...fixture.content, capture: { ...fixture.content.capture, consentLabel: "Nouveau texte" } },
    });
    await publishQuiz(a.ctx(), quizId);
    const versions = (await versionsOf(quizId)).sort((x, y) => x.versionNumber - y.versionNumber);
    expect(versions.map((v) => [v.versionNumber, v.consentVersion])).toEqual([
      [1, 1],
      [2, 1],
      [3, 2],
    ]);
  });

  it("deux quiz de même titre : Origines distinctes (suffixe)", async () => {
    const title = `Même ${uniqueSuffix()}`;
    const first = await createPublishedQuiz(a, title);
    const second = await createPublishedQuiz(a, title);
    const rows = await db
      .select({ sourceId: quizzes.sourceId })
      .from(quizzes)
      .where(eq(quizzes.workspaceId, a.workspaceId));
    const ids = rows.map((r) => r.sourceId);
    expect(new Set(ids).size).toBe(2);
    expect(first.quizId).not.toBe(second.quizId);
    const names = await db.select({ name: sources.name }).from(sources).where(eq(sources.type, "quiz"));
    expect(names.map((n) => n.name)).toEqual(expect.arrayContaining([`Quiz : ${title}`, `Quiz : ${title} (2)`]));
  });
});

describe("cycle de vie", () => {
  it("dépublier -> « unpublished » ; archiver -> retiré de la liste par défaut ; restaurer -> brouillon", async () => {
    const { quizId } = await createPublishedQuiz(a);
    expect(await unpublishQuiz(a.ctx(), quizId)).toMatchObject({
      success: true,
      data: { displayStatus: "unpublished" },
    });
    expect(await unpublishQuiz(a.ctx(), quizId)).toMatchObject({ success: false, code: "VALIDATION" });
    expect(await versionsOf(quizId)).toHaveLength(1);

    expect(await archiveQuiz(a.ctx(), quizId)).toMatchObject({ success: true, data: { status: "archived" } });
    expect((await listQuizzes(a.ctx(), "active")).some((q) => q.id === quizId)).toBe(false);
    expect((await listQuizzes(a.ctx(), "archived")).some((q) => q.id === quizId)).toBe(true);

    expect(await restoreQuiz(a.ctx(), quizId)).toMatchObject({ success: true, data: { status: "draft" } });
    const [row] = await db.select().from(quizzes).where(eq(quizzes.id, quizId));
    expect(row?.archivedAt).toBeNull();
  });

  it("dupliquer : brouillon « (copie) », nouveaux identifiants remappés, sans version ni Origine", async () => {
    const { quizId, fixture } = await createPublishedQuiz(a, "Original");
    const copy = await duplicateQuiz(a.ctx(), quizId);
    expect(copy).toMatchObject({
      success: true,
      data: { title: "Original (copie)", status: "draft", latestVersion: null, completedCount: 0 },
    });
    if (!copy.success) return;
    expect(copy.data.slug).not.toBe((await getQuiz(a.ctx(), quizId))?.slug);
    const [row] = await db.select().from(quizzes).where(eq(quizzes.id, copy.data.id));
    expect(row?.sourceId).toBeNull();

    const originalIds = new Set([
      ...fixture.content.profiles.map((p) => p.id),
      ...fixture.content.questions.flatMap((q) => [q.id, ...q.answers.map((ans) => ans.id)]),
    ]);
    const copyIds = [
      ...copy.data.content.profiles.map((p) => p.id),
      ...copy.data.content.questions.flatMap((q) => [q.id, ...q.answers.map((ans) => ans.id)]),
    ];
    expect(copyIds.some((id) => originalIds.has(id))).toBe(false);
    const copyProfiles = new Set(copy.data.content.profiles.map((p) => p.id));
    expect(
      copy.data.content.questions.every((q) =>
        q.answers.every(
          (ans) => ans.profilePoints.length > 0 && ans.profilePoints.every((e) => copyProfiles.has(e.profileId)),
        ),
      ),
    ).toBe(true);
  });

  it("cloneQuizContentWithNewIds : points remappés (valeurs gardées), entrée orpheline retirée, champs renumérotés", () => {
    const { content, profileA, profileB } = publishableContent(a.tagIds);
    const q1 = content.questions[0];
    if (!q1) throw new Error("fixture");
    const fieldId = randomUUID();
    const source = withCapture(
      {
        ...content,
        questions: [
          {
            ...q1,
            answers: q1.answers.map((ans) => ({
              ...ans,
              profilePoints: [
                { profileId: profileA, points: 7 },
                { profileId: profileB, points: 0 },
                { profileId: randomUUID(), points: 3 },
              ],
            })),
          },
        ],
      },
      { extraFields: [{ id: fieldId, label: "Ville", required: true, type: "choice", options: ["Dakar", "Lyon"] }] },
    );
    const clone = cloneQuizContentWithNewIds(source);
    const [newA, newB] = clone.profiles.map((p) => p.id);
    expect(newA).not.toBe(profileA);
    expect(clone.questions[0]?.answers[0]?.profilePoints).toEqual([
      { profileId: newA, points: 7 },
      { profileId: newB, points: 0 },
    ]);
    expect(clone.capture.extraFields).toEqual([
      {
        id: expect.not.stringMatching(fieldId),
        label: "Ville",
        required: true,
        type: "choice",
        options: ["Dakar", "Lyon"],
      },
    ]);
    expect(clone.profiles[0]?.strengths).toEqual(source.profiles[0]?.strengths);
    // Copie profonde : l'original n'est pas touché
    expect(source.capture.extraFields[0]?.id).toBe(fieldId);
  });
});

describe("suppression", () => {
  it("impact annoncé puis suppression : versions, visites, participations supprimées ; contacts, Activités et Origine conservés", async () => {
    const { quizId } = await createPublishedQuiz(a);
    const [quiz] = await db.select().from(quizzes).where(eq(quizzes.id, quizId));
    const [version] = await versionsOf(quizId);
    if (!quiz || !version) throw new Error("fixture");
    await db.insert(quizVisits).values([
      { workspaceId: a.workspaceId, quizId, sessionId: "visit_session_000001" },
      { workspaceId: a.workspaceId, quizId, sessionId: "visit_session_000002" },
    ]);
    await db.insert(quizSubmissions).values([
      { workspaceId: a.workspaceId, quizId, versionId: version.id, sessionId: "visit_session_000001" },
      {
        workspaceId: a.workspaceId,
        quizId,
        versionId: version.id,
        sessionId: "visit_session_000002",
        status: "completed",
        profileId: version.id,
        completedAt: new Date(),
      },
      // Terminée sans capture (capture après le résultat, répondante partie sans rien laisser)
      {
        workspaceId: a.workspaceId,
        quizId,
        versionId: version.id,
        sessionId: "visit_session_000003",
        status: "completed",
        profileId: version.id,
        completedAt: new Date(),
      },
    ]);
    await db
      .update(quizSubmissions)
      .set({ capturedAt: sql`${quizSubmissions.completedAt}` })
      .where(and(eq(quizSubmissions.quizId, quizId), eq(quizSubmissions.sessionId, "visit_session_000002")));
    const [contact] = await db
      .insert(contacts)
      .values({ workspaceId: a.workspaceId, email: `q-${uniqueSuffix()}@test.invalid`, sourceId: quiz.sourceId })
      .returning({ id: contacts.id });
    if (!contact) throw new Error("fixture");
    await db
      .insert(interactions)
      .values({ workspaceId: a.workspaceId, contactId: contact.id, type: "quiz_completed", metadata: { quizId } });

    expect(await getQuizDeletionImpact(a.ctx(), quizId)).toEqual({
      success: true,
      data: { completed: 2, captured: 1, started: 3, visits: 2, pausedSequences: 0 },
    });
    expect(await deleteQuiz(a.ctx(), quizId)).toMatchObject({ success: true, data: { id: quizId } });

    expect(await db.select().from(quizzes).where(eq(quizzes.id, quizId))).toHaveLength(0);
    expect(await versionsOf(quizId)).toHaveLength(0);
    expect(await db.select().from(quizVisits).where(eq(quizVisits.quizId, quizId))).toHaveLength(0);
    expect(await db.select().from(quizSubmissions).where(eq(quizSubmissions.quizId, quizId))).toHaveLength(0);
    expect(await db.select().from(contacts).where(eq(contacts.id, contact.id))).toHaveLength(1);
    expect(await db.select().from(interactions).where(eq(interactions.contactId, contact.id))).toHaveLength(1);
    expect(
      await db
        .select()
        .from(sources)
        .where(eq(sources.id, quiz.sourceId as string)),
    ).toHaveLength(1);
    // L'adresse est libérée
    expect(await isSlugTaken(quiz.slug)).toBe(false);
  });
});

describe("contenus v1 enregistrés avant l'ADR 005", () => {
  /** Contenu v1 équivalent à la fixture (1 réponse = 1 profil), tel qu'enregistré le 28/11/2026. */
  function v1Of(content: ReturnType<typeof publishableContent>["content"]) {
    return {
      schemaVersion: 1,
      introduction: content.introduction,
      questions: content.questions.map((q) => ({
        id: q.id,
        text: q.text,
        answers: q.answers.map((ans) => ({
          id: ans.id,
          text: ans.text,
          profileId: ans.profilePoints[0]?.profileId ?? null,
        })),
      })),
      profiles: content.profiles.map((p) => ({
        id: p.id,
        name: p.name,
        priority: p.priority,
        resultTitle: p.resultTitle,
        resultText: p.resultText,
        tagId: p.tagId,
        ctaLabel: p.ctaLabel,
        ctaUrl: p.ctaUrl,
      })),
      capture: {
        text: content.capture.text,
        consentLabel: content.capture.consentLabel,
        heardFrom: content.capture.heardFrom,
      },
    };
  }

  it("brouillon et version v1 lus en v2 ; republier sans modification ne crée pas de version ; réécrit en v2 à l'enregistrement", async () => {
    const { quizId, fixture } = await createPublishedQuiz(a);
    const v1 = v1Of(fixture.content);
    // Simule l'état d'avant la refonte : version publiée et brouillon en v1 dans le jsonb
    await db.update(quizVersions).set({ content: v1 }).where(eq(quizVersions.quizId, quizId));
    await db.update(quizzes).set({ content: v1 }).where(eq(quizzes.id, quizId));

    const detail = await getQuiz(a.ctx(), quizId);
    expect(detail?.isContentValid).toBe(true);
    expect(detail?.content).toMatchObject({
      schemaVersion: 2,
      capture: { mode: "before_result", fields: { firstName: "optional", lastName: "hidden", phone: "hidden" } },
    });
    expect(detail?.content.questions[0]?.answers[0]?.profilePoints).toEqual([
      { profileId: fixture.profileA, points: 1 },
    ]);

    // Comparaison sur le contenu converti : pas de nouvelle version
    expect(await publishQuiz(a.ctx(), quizId)).toMatchObject({
      success: true,
      data: { versionCreated: false, versionNumber: 1 },
    });
    // Enregistrement automatique : le brouillon devient v2, toujours identique à la version convertie
    if (!detail) throw new Error("fixture");
    expect(await updateQuizDraft(a.ctx(), { quizId, content: detail.content })).toMatchObject({
      success: true,
      data: { hasUnpublishedChanges: false },
    });
    const [row] = await db.select({ content: quizzes.content }).from(quizzes).where(eq(quizzes.id, quizId));
    expect(row?.content).toMatchObject({ schemaVersion: 2 });
    // La version publiée reste v1 en base (immuable)
    const [version] = await versionsOf(quizId);
    expect(version?.content).toMatchObject({ schemaVersion: 1 });
  });

  it("dupliquer un brouillon v1 : copie v2 aux points remappés", async () => {
    const { quizId, fixture } = await createPublishedQuiz(a);
    await db
      .update(quizzes)
      .set({ content: v1Of(fixture.content) })
      .where(eq(quizzes.id, quizId));
    const copy = await duplicateQuiz(a.ctx(), quizId);
    if (!copy.success) throw new Error("duplication");
    expect(copy.data.content.schemaVersion).toBe(2);
    const ids = new Set(copy.data.content.profiles.map((p) => p.id));
    expect(
      copy.data.content.questions.flatMap((q) => q.answers.map((ans) => ans.profilePoints[0]?.profileId)),
    ).toSatisfy((list: (string | undefined)[]) => list.every((id) => id !== undefined && ids.has(id)));
  });
});

describe("isolation multi-tenant", () => {
  it("un membre de B ne peut ni lire, ni modifier, ni publier, ni supprimer un quiz de A", async () => {
    const { quizId, fixture } = await createPublishedQuiz(a);
    const asB = b.ctx();
    expect(await getQuiz(asB, quizId)).toBeNull();
    expect((await listQuizzes(asB, "all")).some((q) => q.id === quizId)).toBe(false);
    expect(await updateQuizDraft(asB, { quizId, title: "piraté", content: fixture.content })).toMatchObject({
      code: "NOT_FOUND",
    });
    expect(await publishQuiz(asB, quizId)).toMatchObject({ code: "NOT_FOUND" });
    expect(await duplicateQuiz(asB, quizId)).toMatchObject({ code: "NOT_FOUND" });
    expect(await unpublishQuiz(asB, quizId)).toMatchObject({ code: "NOT_FOUND" });
    expect(await archiveQuiz(asB, quizId)).toMatchObject({ code: "NOT_FOUND" });
    expect(await getQuizDeletionImpact(asB, quizId)).toMatchObject({ code: "NOT_FOUND" });
    expect(await deleteQuiz(asB, quizId)).toMatchObject({ code: "NOT_FOUND" });
    expect(await getPublishIssues(asB, quizId)).toMatchObject({ code: "NOT_FOUND" });

    const [row] = await db
      .select()
      .from(quizzes)
      .where(and(eq(quizzes.id, quizId), eq(quizzes.workspaceId, a.workspaceId)));
    expect(row).toMatchObject({ status: "published", hasUnpublishedChanges: false });
    expect(row?.title).not.toBe("piraté");
  });
});
