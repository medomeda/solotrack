import { and, count, desc, eq, inArray, like, ne, or, type SQL, sql } from "drizzle-orm";

import { QUIZ_STATUSES, QUIZ_TITLE_MAX_LENGTH, type QuizStatus } from "@/db/constants";
import { quizSubmissions, quizVersions, quizVisits, quizzes, sources, tags } from "@/db/schema";
import { db } from "@/lib/db";
import { isUniqueViolation } from "@/lib/db-errors";
import { log } from "@/lib/logger";
import { type PublishIssue, suggestQuizSlug, validateForPublish, withSlugSuffix } from "@/lib/quiz-engine";
import { fail, ok, type Result } from "@/lib/result";
import {
  defaultQuizContent,
  isSameQuizContent,
  parseStoredQuizContent,
  type QuizContent,
} from "@/server/schemas/quiz-content";
import type { CreateQuizData, QuizListFilter, UpdateQuizDraftData } from "@/server/schemas/quizzes";
import type { DbTransaction } from "@/server/services/contacts";
import { countSequencesUsingTrigger, pauseSequencesForDeletedTriggerInTx } from "@/server/services/sequence-enrollment";
import type { WorkspaceContext } from "@/server/services/workspace-context";

import { randomUUID } from "node:crypto";

/* -------------------------------------------------------------------------- */
/* Types exposés à l'interface                                                */
/* -------------------------------------------------------------------------- */

/** Statut affiché : `unpublished` = brouillon qui a déjà été publié (lien coupé, versions conservées). */
export type QuizDisplayStatus = "draft" | "published" | "unpublished" | "archived";

export type QuizListItem = {
  id: string;
  title: string;
  slug: string;
  status: QuizStatus;
  displayStatus: QuizDisplayStatus;
  hasUnpublishedChanges: boolean;
  completedCount: number;
  /** Adresse publique (`/q/<slug>`), active seulement si `status === "published"`. */
  publicPath: string;
  createdAt: Date;
  updatedAt: Date;
  firstPublishedAt: Date | null;
};

export type QuizDetail = QuizListItem & {
  content: QuizContent;
  /** Faux si le contenu stocké ne respecte plus le contrat : le contenu renvoyé est alors le contenu par défaut. */
  isContentValid: boolean;
  /** L'adresse est figée dès la première publication (ADR 004 §3). */
  isSlugLocked: boolean;
  latestVersion: { id: string; number: number; publishedAt: Date } | null;
};

export type QuizDraftSaved = { savedAt: Date; slug: string; hasUnpublishedChanges: boolean };

export type PublishOutcome =
  | { status: "blocked"; issues: PublishIssue[] }
  | { status: "published"; versionNumber: number; versionCreated: boolean; publicPath: string };

/** `completed` : participations terminées, dont `captured` avec un contact capturé (ADR 005 §6). */
/** `pausedSequences` : Séquences (actives ou en pause) déclenchées par ce quiz, mises en pause par la suppression (ADR 009 §6). */
export type QuizDeletionImpact = {
  completed: number;
  captured: number;
  started: number;
  visits: number;
  pausedSequences: number;
};

/* -------------------------------------------------------------------------- */
/* Utilitaires                                                                */
/* -------------------------------------------------------------------------- */

const READ_ONLY_MESSAGE = "Un quiz archivé est en lecture seule";
const SLUG_TAKEN_MESSAGE = "Cette adresse est déjà prise";

function toQuizStatus(value: string): QuizStatus {
  return QUIZ_STATUSES.find((status) => status === value) ?? "draft";
}

function displayStatusOf(status: QuizStatus, firstPublishedAt: Date | null): QuizDisplayStatus {
  if (status === "draft" && firstPublishedAt) return "unpublished";
  return status;
}

export function quizPublicPath(slug: string): string {
  return `/q/${slug}`;
}

function logFailure(event: string, ctx: WorkspaceContext, error: unknown, quizId?: string): void {
  log("error", event, {
    workspaceId: ctx.workspaceId,
    userId: ctx.userId,
    ...(quizId ? { quizId } : {}),
    errorName: error instanceof Error ? error.name : "unknown",
  });
}

/**
 * Adresse prise sur TOUTE la plateforme ? Réponse booléenne seulement (ne révèle ni workspace ni titre).
 * `exclude` : le quiz en cours d'édition, exclu seulement s'il appartient bien au workspace (un id d'un autre workspace
 * ne doit pas rendre l'adresse « disponible »).
 */
export async function isSlugTaken(slug: string, exclude?: { quizId: string; workspaceId: string }): Promise<boolean> {
  const [row] = await db
    .select({ id: quizzes.id })
    .from(quizzes)
    .where(
      and(
        eq(quizzes.slug, slug),
        exclude ? or(ne(quizzes.id, exclude.quizId), ne(quizzes.workspaceId, exclude.workspaceId)) : undefined,
      ),
    )
    .limit(1);
  return row !== undefined;
}

/** Première adresse libre parmi `base`, `base-2`, `base-3`… */
async function findFreeSlug(base: string): Promise<string> {
  const rows = await db
    .select({ slug: quizzes.slug })
    .from(quizzes)
    .where(like(quizzes.slug, `${base}%`));
  const taken = new Set(rows.map((row) => row.slug));
  for (let n = 1; n < 10_000; n++) {
    const candidate = withSlugSuffix(base, n);
    if (!taken.has(candidate)) return candidate;
  }
  return withSlugSuffix(base, Date.now());
}

/** Insère un brouillon avec une adresse proposée ; nouvel essai si une autre création a pris l'adresse entre-temps. */
async function insertDraft(
  ctx: WorkspaceContext,
  title: string,
  content: QuizContent,
): Promise<{ id: string; slug: string }> {
  const base = suggestQuizSlug(title);
  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = await findFreeSlug(base);
    try {
      const [row] = await db
        .insert(quizzes)
        .values({ workspaceId: ctx.workspaceId, createdBy: ctx.userId, title, slug, content })
        .returning({ id: quizzes.id, slug: quizzes.slug });
      if (!row) throw new Error("insert_returned_nothing");
      return row;
    } catch (e) {
      if (!isUniqueViolation(e)) throw e;
    }
  }
  throw new Error("slug_allocation_failed");
}

async function latestVersionOf(
  tx: DbTransaction | typeof db,
  ctx: WorkspaceContext,
  quizId: string,
): Promise<{
  id: string;
  versionNumber: number;
  title: string;
  content: unknown;
  consentVersion: number;
  createdAt: Date;
} | null> {
  const [row] = await tx
    .select({
      id: quizVersions.id,
      versionNumber: quizVersions.versionNumber,
      title: quizVersions.title,
      content: quizVersions.content,
      consentVersion: quizVersions.consentVersion,
      createdAt: quizVersions.createdAt,
    })
    .from(quizVersions)
    .where(and(eq(quizVersions.workspaceId, ctx.workspaceId), eq(quizVersions.quizId, quizId)))
    .orderBy(desc(quizVersions.versionNumber))
    .limit(1);
  return row ?? null;
}

/** Le brouillon diffère-t-il de la dernière version publiée ? (`false` sans version.) */
function differsFromVersion(
  version: { title: string; content: unknown } | null,
  title: string,
  content: QuizContent,
): boolean {
  if (!version) return false;
  const published = parseStoredQuizContent(version.content);
  return !published || version.title !== title || !isSameQuizContent(published, content);
}

/**
 * Copie profonde du contenu avec de NOUVEAUX identifiants : questions, réponses, profils (remappés dans les
 * `profilePoints`) et champs complémentaires. Une entrée de points vers un profil inconnu est retirée.
 */
export function cloneQuizContentWithNewIds(content: QuizContent): QuizContent {
  const profileIds = new Map(content.profiles.map((profile) => [profile.id, randomUUID()]));
  return {
    ...content,
    // ADR 006 §9 : le mode, les points globaux et les plages sont copiés par valeur (jeu inactif compris)
    scoring: { ...content.scoring },
    profiles: content.profiles.map((profile) => ({
      ...profile,
      id: profileIds.get(profile.id) as string,
      scoreRange: profile.scoreRange ? { ...profile.scoreRange } : null,
      strengths: [...profile.strengths],
      improvements: [...profile.improvements],
      recommendations: [...profile.recommendations],
    })),
    questions: content.questions.map((question) => ({
      ...question,
      id: randomUUID(),
      answers: question.answers.map((answer) => ({
        ...answer,
        id: randomUUID(),
        profilePoints: answer.profilePoints.flatMap((entry) => {
          const profileId = profileIds.get(entry.profileId);
          return profileId ? [{ profileId, points: entry.points }] : [];
        }),
      })),
    })),
    capture: {
      ...content.capture,
      fields: { ...content.capture.fields },
      extraFields: content.capture.extraFields.map((field) =>
        field.type === "choice"
          ? { ...field, id: randomUUID(), options: [...field.options] }
          : { ...field, id: randomUUID() },
      ),
      heardFrom: { ...content.capture.heardFrom, options: [...content.capture.heardFrom.options] },
    },
  };
}

/* -------------------------------------------------------------------------- */
/* Lectures                                                                   */
/* -------------------------------------------------------------------------- */

const quizColumns = {
  id: quizzes.id,
  title: quizzes.title,
  slug: quizzes.slug,
  status: quizzes.status,
  hasUnpublishedChanges: quizzes.hasUnpublishedChanges,
  createdAt: quizzes.createdAt,
  updatedAt: quizzes.updatedAt,
  firstPublishedAt: quizzes.firstPublishedAt,
};

type QuizRow = {
  id: string;
  title: string;
  slug: string;
  status: string;
  hasUnpublishedChanges: boolean;
  createdAt: Date;
  updatedAt: Date;
  firstPublishedAt: Date | null;
};

function toListItem(row: QuizRow, completedCount: number): QuizListItem {
  const status = toQuizStatus(row.status);
  return {
    ...row,
    status,
    displayStatus: displayStatusOf(status, row.firstPublishedAt),
    completedCount,
    publicPath: quizPublicPath(row.slug),
  };
}

async function completedCounts(ctx: WorkspaceContext, quizIds: string[]): Promise<Map<string, number>> {
  if (quizIds.length === 0) return new Map();
  const rows = await db
    .select({ quizId: quizSubmissions.quizId, total: count() })
    .from(quizSubmissions)
    .where(
      and(
        eq(quizSubmissions.workspaceId, ctx.workspaceId),
        inArray(quizSubmissions.quizId, quizIds),
        eq(quizSubmissions.status, "completed"),
      ),
    )
    .groupBy(quizSubmissions.quizId);
  return new Map(rows.map((row) => [row.quizId, row.total]));
}

/** Quiz du workspace, les plus récemment modifiés d'abord. `active` = tout sauf les archivés. */
export async function listQuizzes(ctx: WorkspaceContext, filter: QuizListFilter): Promise<QuizListItem[]> {
  let statusCondition: SQL | undefined;
  if (filter === "active") statusCondition = ne(quizzes.status, "archived");
  else if (filter !== "all") statusCondition = eq(quizzes.status, filter);
  const rows = await db
    .select(quizColumns)
    .from(quizzes)
    .where(and(eq(quizzes.workspaceId, ctx.workspaceId), statusCondition))
    .orderBy(desc(quizzes.updatedAt), desc(quizzes.id));
  const counts = await completedCounts(
    ctx,
    rows.map((row) => row.id),
  );
  return rows.map((row) => toListItem(row, counts.get(row.id) ?? 0));
}

export async function getQuiz(ctx: WorkspaceContext, quizId: string): Promise<QuizDetail | null> {
  const [row] = await db
    .select({ ...quizColumns, content: quizzes.content })
    .from(quizzes)
    .where(and(eq(quizzes.workspaceId, ctx.workspaceId), eq(quizzes.id, quizId)))
    .limit(1);
  if (!row) return null;

  const { content: storedContent, ...rest } = row;
  const content = parseStoredQuizContent(storedContent);
  if (!content) log("warn", "quiz.invalid_content", { workspaceId: ctx.workspaceId, quizId });
  const [latest, counts] = await Promise.all([latestVersionOf(db, ctx, quizId), completedCounts(ctx, [quizId])]);

  return {
    ...toListItem(rest, counts.get(quizId) ?? 0),
    content: content ?? defaultQuizContent(),
    isContentValid: content !== null,
    isSlugLocked: latest !== null || row.firstPublishedAt !== null,
    latestVersion: latest ? { id: latest.id, number: latest.versionNumber, publishedAt: latest.createdAt } : null,
  };
}

/** Problèmes bloquants actuels (étape Publication), sans rien publier. */
export async function getPublishIssues(ctx: WorkspaceContext, quizId: string): Promise<Result<PublishIssue[]>> {
  try {
    const [row] = await db
      .select({ title: quizzes.title, slug: quizzes.slug, content: quizzes.content })
      .from(quizzes)
      .where(and(eq(quizzes.workspaceId, ctx.workspaceId), eq(quizzes.id, quizId)))
      .limit(1);
    if (!row) return fail("NOT_FOUND");
    const content = parseStoredQuizContent(row.content);
    if (!content) return fail("INTERNAL");
    const tagIds = await workspaceTagIds(db, ctx);
    return ok(validateForPublish({ title: row.title, slug: row.slug, content, tagIds }));
  } catch (e) {
    logFailure("quiz.publish_issues_failed", ctx, e, quizId);
    return fail("INTERNAL");
  }
}

async function workspaceTagIds(tx: DbTransaction | typeof db, ctx: WorkspaceContext): Promise<Set<string>> {
  const rows = await tx.select({ id: tags.id }).from(tags).where(eq(tags.workspaceId, ctx.workspaceId));
  return new Set(rows.map((row) => row.id));
}

/* -------------------------------------------------------------------------- */
/* Écritures                                                                  */
/* -------------------------------------------------------------------------- */

export async function createQuiz(ctx: WorkspaceContext, data: CreateQuizData): Promise<Result<QuizDetail>> {
  try {
    const created = await insertDraft(ctx, data.title, defaultQuizContent());
    log("info", "quiz.created", { workspaceId: ctx.workspaceId, quizId: created.id, userId: ctx.userId });
    const detail = await getQuiz(ctx, created.id);
    return detail ? ok(detail) : fail("INTERNAL");
  } catch (e) {
    logFailure("quiz.create_failed", ctx, e);
    return fail("INTERNAL");
  }
}

/**
 * Enregistrement automatique, « dernier écrit gagne ». Quiz archivé : `FORBIDDEN`. Adresse : refusée si le quiz a
 * déjà été publié (`VALIDATION`) ou si elle est prise (`NAME_TAKEN`). `hasUnpublishedChanges` recalculé par
 * comparaison avec la dernière version publiée (revenir au contenu publié efface l'indicateur).
 */
export async function updateQuizDraft(
  ctx: WorkspaceContext,
  data: UpdateQuizDraftData,
): Promise<Result<QuizDraftSaved>> {
  try {
    return await db.transaction(async (tx) => {
      const [quiz] = await tx
        .select({
          title: quizzes.title,
          slug: quizzes.slug,
          status: quizzes.status,
          firstPublishedAt: quizzes.firstPublishedAt,
        })
        .from(quizzes)
        .where(and(eq(quizzes.workspaceId, ctx.workspaceId), eq(quizzes.id, data.quizId)))
        .limit(1)
        .for("update");
      if (!quiz) return fail("NOT_FOUND");
      if (quiz.status === "archived") return fail("FORBIDDEN", undefined, READ_ONLY_MESSAGE);

      const latest = await latestVersionOf(tx, ctx, data.quizId);
      const slug = data.slug ?? quiz.slug;
      if (slug !== quiz.slug) {
        if (latest || quiz.firstPublishedAt) {
          return fail("VALIDATION", undefined, "L'adresse ne peut plus être modifiée après la première publication");
        }
        const [other] = await tx
          .select({ id: quizzes.id })
          .from(quizzes)
          .where(and(eq(quizzes.slug, slug), ne(quizzes.id, data.quizId)))
          .limit(1);
        if (other) return fail("NAME_TAKEN", undefined, SLUG_TAKEN_MESSAGE);
      }

      const title = data.title ?? quiz.title;
      const hasUnpublishedChanges = differsFromVersion(latest, title, data.content);
      const savedAt = new Date();
      await tx
        .update(quizzes)
        .set({ title, slug, content: data.content, hasUnpublishedChanges, updatedAt: savedAt })
        .where(and(eq(quizzes.workspaceId, ctx.workspaceId), eq(quizzes.id, data.quizId)));
      return ok({ savedAt, slug, hasUnpublishedChanges });
    });
  } catch (e) {
    if (isUniqueViolation(e)) return fail("NAME_TAKEN", undefined, SLUG_TAKEN_MESSAGE);
    logFailure("quiz.update_failed", ctx, e, data.quizId);
    return fail("INTERNAL");
  }
}

/** Nouveau brouillon : contenu copié avec de nouveaux identifiants, « (copie) », nouvelle adresse, sans version. */
export async function duplicateQuiz(ctx: WorkspaceContext, quizId: string): Promise<Result<QuizDetail>> {
  try {
    const [source] = await db
      .select({ title: quizzes.title, content: quizzes.content })
      .from(quizzes)
      .where(and(eq(quizzes.workspaceId, ctx.workspaceId), eq(quizzes.id, quizId)))
      .limit(1);
    if (!source) return fail("NOT_FOUND");
    const content = parseStoredQuizContent(source.content);
    if (!content) return fail("INTERNAL");

    const suffix = " (copie)";
    const base = source.title.trim() || "Quiz";
    const title = `${base.slice(0, QUIZ_TITLE_MAX_LENGTH - suffix.length).trimEnd()}${suffix}`;
    const created = await insertDraft(ctx, title, cloneQuizContentWithNewIds(content));
    log("info", "quiz.duplicated", { workspaceId: ctx.workspaceId, quizId: created.id, fromQuizId: quizId });
    const detail = await getQuiz(ctx, created.id);
    return detail ? ok(detail) : fail("INTERNAL");
  } catch (e) {
    logFailure("quiz.duplicate_failed", ctx, e, quizId);
    return fail("INTERNAL");
  }
}

/** Origine « Quiz : <titre> » (suffixe « (2) »… si le nom est pris dans le workspace), créée à la 1re publication. */
async function createQuizSource(tx: DbTransaction, ctx: WorkspaceContext, title: string): Promise<string> {
  const base = `Quiz : ${title}`;
  const rows = await tx
    .select({ name: sources.name })
    .from(sources)
    .where(and(eq(sources.workspaceId, ctx.workspaceId), like(sources.name, `${base.replace(/[\\%_]/g, "\\$&")}%`)));
  const taken = new Set(rows.map((row) => row.name));
  for (let n = 1; n < 1000; n++) {
    const name = n === 1 ? base : `${base} (${n})`;
    if (taken.has(name)) continue;
    const [created] = await tx
      .insert(sources)
      .values({ workspaceId: ctx.workspaceId, name, type: "quiz" })
      .onConflictDoNothing({ target: [sources.workspaceId, sources.name] })
      .returning({ id: sources.id });
    if (created) return created.id;
  }
  throw new Error("source_allocation_failed");
}

/**
 * Publication (transaction, quiz verrouillé) : contrôles bloquants ; nouvelle version seulement si aucune n'existe
 * ou si le titre / le contenu diffèrent de la dernière ; `consent_version` +1 si le libellé change ; Origine créée à
 * la première publication ; statut `published`, plus de modifications non publiées.
 */
export async function publishQuiz(ctx: WorkspaceContext, quizId: string): Promise<Result<PublishOutcome>> {
  try {
    return await db.transaction(async (tx) => {
      const [quiz] = await tx
        .select({
          title: quizzes.title,
          slug: quizzes.slug,
          status: quizzes.status,
          content: quizzes.content,
          sourceId: quizzes.sourceId,
          firstPublishedAt: quizzes.firstPublishedAt,
        })
        .from(quizzes)
        .where(and(eq(quizzes.workspaceId, ctx.workspaceId), eq(quizzes.id, quizId)))
        .limit(1)
        .for("update");
      if (!quiz) return fail("NOT_FOUND");
      if (quiz.status === "archived") return fail("FORBIDDEN", undefined, READ_ONLY_MESSAGE);

      const content = parseStoredQuizContent(quiz.content);
      if (!content) {
        log("warn", "quiz.invalid_content", { workspaceId: ctx.workspaceId, quizId });
        return fail("INTERNAL");
      }
      const title = quiz.title.trim();
      const issues = validateForPublish({ title, slug: quiz.slug, content, tagIds: await workspaceTagIds(tx, ctx) });
      if (issues.length > 0) return ok({ status: "blocked", issues } satisfies PublishOutcome);

      const latest = await latestVersionOf(tx, ctx, quizId);
      const versionCreated = latest === null || differsFromVersion(latest, title, content);
      let versionNumber = latest?.versionNumber ?? 1;
      if (versionCreated) {
        const previousLabel = latest ? parseStoredQuizContent(latest.content)?.capture.consentLabel : undefined;
        const consentVersion = latest
          ? latest.consentVersion + (previousLabel === content.capture.consentLabel ? 0 : 1)
          : 1;
        versionNumber = (latest?.versionNumber ?? 0) + 1;
        await tx.insert(quizVersions).values({
          workspaceId: ctx.workspaceId,
          quizId,
          versionNumber,
          title,
          content,
          consentVersion,
          publishedBy: ctx.userId,
        });
      }

      const sourceId = quiz.sourceId ?? (await createQuizSource(tx, ctx, title));
      await tx
        .update(quizzes)
        .set({
          status: "published",
          title,
          hasUnpublishedChanges: false,
          sourceId,
          // Horloge de la base : comparée à `created_at` / `started_at` (défaut DB) pour la période des statistiques
          firstPublishedAt: sql`coalesce(${quizzes.firstPublishedAt}, now())`,
        })
        .where(and(eq(quizzes.workspaceId, ctx.workspaceId), eq(quizzes.id, quizId)));

      log("info", "quiz.published", { workspaceId: ctx.workspaceId, quizId, userId: ctx.userId, versionNumber });
      return ok({
        status: "published",
        versionNumber,
        versionCreated,
        publicPath: quizPublicPath(quiz.slug),
      } satisfies PublishOutcome);
    });
  } catch (e) {
    logFailure("quiz.publish_failed", ctx, e, quizId);
    return fail("INTERNAL");
  }
}

/** Transition de statut conditionnelle ; `VALIDATION` si le quiz n'est pas dans l'état attendu. */
async function transition(
  ctx: WorkspaceContext,
  quizId: string,
  from: readonly QuizStatus[],
  changes: Partial<typeof quizzes.$inferInsert>,
  event: string,
  wrongStateMessage: string,
): Promise<Result<QuizListItem>> {
  try {
    const rows = await db
      .update(quizzes)
      .set(changes)
      .where(and(eq(quizzes.workspaceId, ctx.workspaceId), eq(quizzes.id, quizId), inArray(quizzes.status, [...from])))
      .returning({ id: quizzes.id });
    if (rows.length === 0) {
      const exists = await getQuiz(ctx, quizId);
      return exists ? fail("VALIDATION", undefined, wrongStateMessage) : fail("NOT_FOUND");
    }
    log("info", event, { workspaceId: ctx.workspaceId, quizId, userId: ctx.userId });
    const detail = await getQuiz(ctx, quizId);
    return detail ? ok(detail) : fail("NOT_FOUND");
  } catch (e) {
    logFailure(`${event}_failed`, ctx, e, quizId);
    return fail("INTERNAL");
  }
}

/** Coupe le lien public ; participations, versions, contacts et statistiques conservés. */
export function unpublishQuiz(ctx: WorkspaceContext, quizId: string): Promise<Result<QuizListItem>> {
  return transition(ctx, quizId, ["published"], { status: "draft" }, "quiz.unpublished", "Ce quiz n'est pas publié");
}

/** Archivé : retiré de la liste par défaut, lien coupé, lecture seule. */
export function archiveQuiz(ctx: WorkspaceContext, quizId: string): Promise<Result<QuizListItem>> {
  return transition(
    ctx,
    quizId,
    ["draft", "published"],
    { status: "archived", archivedAt: new Date() },
    "quiz.archived",
    "Ce quiz est déjà archivé",
  );
}

/** Restaurer : retour en brouillon (lien coupé jusqu'à republication). */
export function restoreQuiz(ctx: WorkspaceContext, quizId: string): Promise<Result<QuizListItem>> {
  return transition(
    ctx,
    quizId,
    ["archived"],
    { status: "draft", archivedAt: null },
    "quiz.restored",
    "Ce quiz n'est pas archivé",
  );
}

async function impactOf(tx: DbTransaction | typeof db, ctx: WorkspaceContext, quizId: string) {
  const [submissions] = await tx
    .select({
      started: count(),
      completed: sql<number>`count(*) filter (where ${quizSubmissions.status} = 'completed')`.mapWith(Number),
      captured: sql<number>`count(*) filter (where ${quizSubmissions.capturedAt} is not null)`.mapWith(Number),
    })
    .from(quizSubmissions)
    .where(and(eq(quizSubmissions.workspaceId, ctx.workspaceId), eq(quizSubmissions.quizId, quizId)));
  const [visits] = await tx
    .select({ total: count() })
    .from(quizVisits)
    .where(and(eq(quizVisits.workspaceId, ctx.workspaceId), eq(quizVisits.quizId, quizId)));
  return {
    completed: submissions?.completed ?? 0,
    captured: submissions?.captured ?? 0,
    started: submissions?.started ?? 0,
    visits: visits?.total ?? 0,
    pausedSequences: await countSequencesUsingTrigger(ctx.workspaceId, { quizId }),
  } satisfies QuizDeletionImpact;
}

/** Impact annoncé avant suppression : participations terminées, démarrages et visites perdus. */
export async function getQuizDeletionImpact(
  ctx: WorkspaceContext,
  quizId: string,
): Promise<Result<QuizDeletionImpact>> {
  try {
    const [quiz] = await db
      .select({ id: quizzes.id })
      .from(quizzes)
      .where(and(eq(quizzes.workspaceId, ctx.workspaceId), eq(quizzes.id, quizId)))
      .limit(1);
    if (!quiz) return fail("NOT_FOUND");
    return ok(await impactOf(db, ctx, quizId));
  } catch (e) {
    logFailure("quiz.impact_failed", ctx, e, quizId);
    return fail("INTERNAL");
  }
}

/**
 * Suppression : versions, visites et participations supprimées (cascade) ; contacts, Étiquettes, Origine et
 * Activités `quiz_completed` CONSERVÉS (aucune clé de l'Activité vers le quiz). Journal `quiz.deleted`.
 */
export async function deleteQuiz(
  ctx: WorkspaceContext,
  quizId: string,
): Promise<Result<{ id: string; impact: QuizDeletionImpact }>> {
  try {
    return await db.transaction(async (tx) => {
      const [quiz] = await tx
        .select({ id: quizzes.id })
        .from(quizzes)
        .where(and(eq(quizzes.workspaceId, ctx.workspaceId), eq(quizzes.id, quizId)))
        .limit(1)
        .for("update");
      if (!quiz) return fail("NOT_FOUND");
      const impact = await impactOf(tx, ctx, quizId);
      // Séquences déclenchées par ce quiz : en pause `trigger_deleted`, même transaction (ADR 009 §6)
      impact.pausedSequences = await pauseSequencesForDeletedTriggerInTx(tx, ctx.workspaceId, { quizId });
      await tx.delete(quizzes).where(and(eq(quizzes.workspaceId, ctx.workspaceId), eq(quizzes.id, quizId)));
      log("info", "quiz.deleted", { workspaceId: ctx.workspaceId, quizId, userId: ctx.userId, ...impact });
      return ok({ id: quizId, impact });
    });
  } catch (e) {
    logFailure("quiz.delete_failed", ctx, e, quizId);
    return fail("INTERNAL");
  }
}
