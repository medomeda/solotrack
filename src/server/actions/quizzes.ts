"use server";

import type { PublishIssue } from "@/lib/quiz-engine";
import { fail, ok, type Result } from "@/lib/result";
import { runAction } from "@/server/actions/run-action";
import {
  checkSlugSchema,
  createQuizSchema,
  listQuizzesSchema,
  quizIdSchema,
  quizStatsSchema,
  updateQuizDraftSchema,
} from "@/server/schemas/quizzes";
import { getQuizStats, type QuizStats } from "@/server/services/quiz-stats";
import {
  archiveQuiz,
  createQuiz,
  deleteQuiz,
  duplicateQuiz,
  getPublishIssues,
  getQuiz,
  getQuizDeletionImpact,
  isSlugTaken,
  listQuizzes,
  type PublishOutcome,
  publishQuiz,
  type QuizDeletionImpact,
  type QuizDetail,
  type QuizDraftSaved,
  type QuizListItem,
  restoreQuiz,
  unpublishQuiz,
  updateQuizDraft,
} from "@/server/services/quizzes";

const LIST_PATH = "/lead-magnets";
// Les pages du constructeur sont dynamiques : elles relisent le quiz à chaque requête
const REVALIDATED_PATHS = [LIST_PATH] as const;

/* Lectures : tous les rôles ------------------------------------------------ */

/** Entrée : `{ status?: "active" | "draft" | "published" | "archived" | "all" }` (défaut `active` = non archivés). */
export async function listQuizzesAction(input?: unknown): Promise<Result<QuizListItem[]>> {
  return runAction(input ?? {}, listQuizzesSchema, "read", async (ctx, data) =>
    ok(await listQuizzes(ctx, data.status)),
  );
}

/** Entrée : `{ quizId }`. Sortie : quiz complet pour le constructeur (contenu brouillon, adresse figée ou non…). */
export async function getQuizAction(input: unknown): Promise<Result<QuizDetail>> {
  return runAction(input, quizIdSchema, "read", async (ctx, data) => {
    const quiz = await getQuiz(ctx, data.quizId);
    return quiz ? ok(quiz) : fail("NOT_FOUND");
  });
}

/** Entrée : `{ quizId, from?: ISO, to?: ISO }` (défaut : depuis la première publication). */
export async function getQuizStatsAction(input: unknown): Promise<Result<QuizStats>> {
  return runAction(input, quizStatsSchema, "read", (ctx, data) => getQuizStats(ctx, data));
}

/** Entrée : `{ quizId }`. Problèmes bloquants actuels, chacun rattaché à son étape (étape Publication). */
export async function getPublishIssuesAction(input: unknown): Promise<Result<PublishIssue[]>> {
  return runAction(input, quizIdSchema, "read", (ctx, data) => getPublishIssues(ctx, data.quizId));
}

/* Écritures courantes : éditeur et admin ----------------------------------- */

/** Entrée : `{ title: string (0-120) }`. Brouillon au contenu par défaut, adresse proposée depuis le titre. */
export async function createQuizAction(input: unknown): Promise<Result<QuizDetail>> {
  return runAction(input, createQuizSchema, "write", (ctx, data) => createQuiz(ctx, data), [LIST_PATH]);
}

/**
 * Enregistrement automatique (« dernier écrit gagne ») : `{ quizId, title?, slug?, content }` (≤ 128 Ko).
 * Erreurs : `FORBIDDEN` (archivé), `VALIDATION` (adresse figée après publication), `NAME_TAKEN` (adresse prise).
 * Pas de revalidation (appelée en continu par le constructeur).
 */
export async function updateQuizDraftAction(input: unknown): Promise<Result<QuizDraftSaved>> {
  return runAction(input, updateQuizDraftSchema, "write", (ctx, data) => updateQuizDraft(ctx, data));
}

/** Entrée : `{ slug, quizId? }`. Sortie : `{ available }` (unicité sur toute la plateforme, rien d'autre révélé). */
export async function checkSlugAction(input: unknown): Promise<Result<{ available: boolean }>> {
  return runAction(input, checkSlugSchema, "write", async (ctx, data) =>
    ok({
      available: !(await isSlugTaken(
        data.slug,
        data.quizId ? { quizId: data.quizId, workspaceId: ctx.workspaceId } : undefined,
      )),
    }),
  );
}

/** Entrée : `{ quizId }`. Nouveau brouillon « (copie) » sans version, participation ni Origine. */
export async function duplicateQuizAction(input: unknown): Promise<Result<QuizDetail>> {
  return runAction(input, quizIdSchema, "write", (ctx, data) => duplicateQuiz(ctx, data.quizId), [LIST_PATH]);
}

/**
 * Entrée : `{ quizId }`. Sortie : `{ status: "blocked", issues }` (rien publié) ou
 * `{ status: "published", versionNumber, versionCreated, publicPath }`. Quiz archivé : `FORBIDDEN`.
 */
export async function publishQuizAction(input: unknown): Promise<Result<PublishOutcome>> {
  return runAction(input, quizIdSchema, "write", (ctx, data) => publishQuiz(ctx, data.quizId), REVALIDATED_PATHS);
}

/* Cycle de vie et suppression : admin -------------------------------------- */

/** Entrée : `{ quizId }`. `published -> draft` (lien coupé, données conservées). */
export async function unpublishQuizAction(input: unknown): Promise<Result<QuizListItem>> {
  return runAction(input, quizIdSchema, "delete", (ctx, data) => unpublishQuiz(ctx, data.quizId), REVALIDATED_PATHS);
}

/** Entrée : `{ quizId }`. `-> archived` (lecture seule, lien coupé). */
export async function archiveQuizAction(input: unknown): Promise<Result<QuizListItem>> {
  return runAction(input, quizIdSchema, "delete", (ctx, data) => archiveQuiz(ctx, data.quizId), REVALIDATED_PATHS);
}

/** Entrée : `{ quizId }`. `archived -> draft`. */
export async function restoreQuizAction(input: unknown): Promise<Result<QuizListItem>> {
  return runAction(input, quizIdSchema, "delete", (ctx, data) => restoreQuiz(ctx, data.quizId), REVALIDATED_PATHS);
}

/** Entrée : `{ quizId }`. Sortie : `{ completed, started, visits }` perdus (à annoncer dans la confirmation). */
export async function getQuizDeletionImpactAction(input: unknown): Promise<Result<QuizDeletionImpact>> {
  return runAction(input, quizIdSchema, "delete", (ctx, data) => getQuizDeletionImpact(ctx, data.quizId));
}

/** Entrée : `{ quizId }`. Contacts, Étiquettes, Origine et Activités conservés. */
export async function deleteQuizAction(input: unknown): Promise<Result<{ id: string; impact: QuizDeletionImpact }>> {
  return runAction(input, quizIdSchema, "delete", (ctx, data) => deleteQuiz(ctx, data.quizId), [
    LIST_PATH,
    "/contacts",
  ]);
}
