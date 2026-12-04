// Server Actions des quiz : rôles (viewer / editor / admin), validation, isolation par le contexte de session.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";
import { createPublishedQuiz, publishableContent } from "@/test/quiz-fixtures";

const { getWorkspaceContext, revalidatePath } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  archiveQuizAction,
  checkSlugAction,
  createQuizAction,
  deleteQuizAction,
  duplicateQuizAction,
  getPublishIssuesAction,
  getQuizAction,
  getQuizDeletionImpactAction,
  getQuizStatsAction,
  listQuizzesAction,
  publishQuizAction,
  restoreQuizAction,
  unpublishQuizAction,
  updateQuizDraftAction,
} from "./quizzes";
import { createTagFromQuizAction } from "./tags";

let a: TestWorkspace;
let b: TestWorkspace;

function actAs(ws: TestWorkspace | null, role: WorkspaceRole = "admin") {
  getWorkspaceContext.mockResolvedValue(ws ? ws.ctx(role) : null);
}

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  revalidatePath.mockReset();
  a = await createTestWorkspace("qa-act");
  b = await createTestWorkspace("qb-act");
});
afterEach(cleanup);

describe("quiz : rôles", () => {
  it("non authentifié : UNAUTHORIZED", async () => {
    actAs(null);
    expect(await listQuizzesAction()).toMatchObject({ code: "UNAUTHORIZED" });
    expect(await createQuizAction({ title: "x" })).toMatchObject({ code: "UNAUTHORIZED" });
  });

  it("viewer : lecture seule (liste, constructeur, statistiques) ; toute écriture FORBIDDEN", async () => {
    const { quizId, fixture } = await createPublishedQuiz(a);
    actAs(a, "viewer");
    expect(await listQuizzesAction()).toMatchObject({ success: true });
    expect(await getQuizAction({ quizId })).toMatchObject({ success: true });
    expect(await getQuizStatsAction({ quizId })).toMatchObject({ success: true });
    expect(await getPublishIssuesAction({ quizId })).toMatchObject({ success: true, data: [] });
    for (const result of [
      await createQuizAction({ title: "x" }),
      await updateQuizDraftAction({ quizId, content: fixture.content }),
      await duplicateQuizAction({ quizId }),
      await publishQuizAction({ quizId }),
      await checkSlugAction({ slug: "abc-def" }),
      await unpublishQuizAction({ quizId }),
      await deleteQuizAction({ quizId }),
      await createTagFromQuizAction({ name: `T-${uniqueSuffix()}` }),
    ]) {
      expect(result).toMatchObject({ success: false, code: "FORBIDDEN" });
    }
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("éditeur : crée, modifie, duplique, publie, crée une Étiquette ; ne dépublie, n'archive ni ne supprime", async () => {
    actAs(a, "editor");
    const created = await createQuizAction({ title: `Éditeur ${uniqueSuffix()}` });
    expect(created).toMatchObject({ success: true });
    if (!created.success) return;
    const quizId = created.data.id;
    const tag = await createTagFromQuizAction({ name: `Profil ${uniqueSuffix()}` });
    expect(tag).toMatchObject({ success: true });
    if (!tag.success) return;

    const { content } = publishableContent([tag.data.id, a.tagIds[0] as string]);
    expect(await updateQuizDraftAction({ quizId, content })).toMatchObject({ success: true });
    expect(await publishQuizAction({ quizId })).toMatchObject({ success: true, data: { status: "published" } });
    expect(await duplicateQuizAction({ quizId })).toMatchObject({ success: true });
    expect(await checkSlugAction({ slug: created.data.slug })).toEqual({ success: true, data: { available: false } });
    expect(await checkSlugAction({ slug: created.data.slug, quizId })).toEqual({
      success: true,
      data: { available: true },
    });

    for (const result of [
      await unpublishQuizAction({ quizId }),
      await archiveQuizAction({ quizId }),
      await restoreQuizAction({ quizId }),
      await getQuizDeletionImpactAction({ quizId }),
      await deleteQuizAction({ quizId }),
    ]) {
      expect(result).toMatchObject({ success: false, code: "FORBIDDEN" });
    }
    expect(revalidatePath).toHaveBeenCalledWith("/lead-magnets");
  });

  it("admin : dépublie, archive, restaure, annonce l'impact et supprime", async () => {
    const { quizId } = await createPublishedQuiz(a);
    actAs(a, "admin");
    expect(await unpublishQuizAction({ quizId })).toMatchObject({ success: true });
    expect(await archiveQuizAction({ quizId })).toMatchObject({ success: true, data: { status: "archived" } });
    expect(await restoreQuizAction({ quizId })).toMatchObject({ success: true, data: { status: "draft" } });
    expect(await getQuizDeletionImpactAction({ quizId })).toEqual({
      success: true,
      data: { completed: 0, captured: 0, started: 0, visits: 0, pausedSequences: 0 },
    });
    expect(await deleteQuizAction({ quizId })).toMatchObject({ success: true });
  });
});

describe("quiz : validation", () => {
  beforeEach(() => actAs(a, "admin"));

  it("entrées invalides : VALIDATION", async () => {
    const { quizId, fixture } = await createPublishedQuiz(a);
    expect(await getQuizAction({ quizId: "pas-un-uuid" })).toMatchObject({ code: "VALIDATION" });
    expect(await createQuizAction({ title: "x".repeat(121) })).toMatchObject({ code: "VALIDATION" });
    expect(await createQuizAction({ title: "x", workspaceId: b.workspaceId })).toMatchObject({ code: "VALIDATION" });
    expect(await updateQuizDraftAction({ quizId, content: { ...fixture.content, extra: 1 } })).toMatchObject({
      code: "VALIDATION",
    });
    // Écriture v2 seulement (ADR 005) : un contenu v1 est refusé
    const v1 = {
      schemaVersion: 1,
      introduction: "",
      questions: [],
      profiles: [],
      capture: { text: "", consentLabel: "", heardFrom: { enabled: false, options: [], allowOther: true } },
    };
    expect(await updateQuizDraftAction({ quizId, content: v1 })).toMatchObject({ code: "VALIDATION" });
    expect(await updateQuizDraftAction({ quizId, slug: "Mauvais_Slug", content: fixture.content })).toMatchObject({
      code: "VALIDATION",
    });
    expect(await checkSlugAction({ slug: "ab" })).toMatchObject({ code: "VALIDATION" });
    expect(
      await getQuizStatsAction({ quizId, from: "2026-12-01T00:00:00Z", to: "2026-01-01T00:00:00Z" }),
    ).toMatchObject({ code: "VALIDATION" });
  });

  it("contenu de plus de 128 Ko : VALIDATION avant toute lecture", async () => {
    const { quizId, fixture } = await createPublishedQuiz(a);
    const huge = { ...fixture.content, introduction: "x".repeat(140_000) };
    expect(await updateQuizDraftAction({ quizId, content: huge })).toMatchObject({ code: "VALIDATION" });
  });
});

describe("quiz : isolation par la session", () => {
  it("un admin de B ne lit, ne modifie, ne publie, ne voit les statistiques ni ne supprime un quiz de A", async () => {
    const { quizId, fixture } = await createPublishedQuiz(a);
    actAs(b, "admin");
    expect(await listQuizzesAction({ status: "all" })).toEqual({ success: true, data: [] });
    for (const result of [
      await getQuizAction({ quizId }),
      await getQuizStatsAction({ quizId }),
      await getPublishIssuesAction({ quizId }),
      await updateQuizDraftAction({ quizId, content: fixture.content }),
      await duplicateQuizAction({ quizId }),
      await publishQuizAction({ quizId }),
      await unpublishQuizAction({ quizId }),
      await archiveQuizAction({ quizId }),
      await getQuizDeletionImpactAction({ quizId }),
      await deleteQuizAction({ quizId }),
    ]) {
      expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    }
    actAs(a, "admin");
    expect(await getQuizAction({ quizId })).toMatchObject({ success: true, data: { status: "published" } });
  });
});
