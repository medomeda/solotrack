/**
 * Page publique du quiz (spec Phase 2 §7, ADR 004 §4 et §7) : SEUL endroit où un contexte d'écriture système
 * (`userId: null`) est construit, à partir du workspace LU DANS LA LIGNE DU QUIZ PUBLIÉ. Aucune entrée du navigateur
 * ne porte de workspace ; slug inconnu, brouillon, dépublié et archivé sont indiscernables (`null`).
 * À n'importer que côté serveur (route API, composant serveur de `/q/[slug]`).
 */
import { and, desc, eq, sql } from "drizzle-orm";

import { contactTags, interactions, quizSubmissions, quizVersions, quizVisits, quizzes, tags } from "@/db/schema";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import {
  buildAnswerSnapshot,
  buildResultView,
  computeResult,
  isValidQuizSlug,
  type PublicQuizContent,
  type QuizResultView,
  toPublicContent,
} from "@/lib/quiz-engine";
import {
  type PublicCompleteEvent,
  type PublicStartEvent,
  type PublicVisitEvent,
  referrerHostOf,
} from "@/server/schemas/public-quiz";
import { parseStoredQuizContent, type QuizContent } from "@/server/schemas/quiz-content";
import { type BrandProfileView, loadBrandProfile } from "@/server/services/brand-profile";
import { type ContactWriteContext, type DbTransaction, upsertContactInTx } from "@/server/services/contacts";

/** Quiz publié résolu depuis son adresse : version servie = la plus récente. */
export type PublishedQuiz = {
  quizId: string;
  workspaceId: string;
  slug: string;
  sourceId: string | null;
  version: { id: string; number: number; title: string; consentVersion: number; content: QuizContent };
};

/** Données lisibles par la page publique : version publiée (sans profils) et profil de marque. Rien d'autre. */
export type PublicQuizView = {
  slug: string;
  versionId: string;
  title: string;
  brand: Omit<BrandProfileView, "isConfigured">;
} & PublicQuizContent;

export function publicLogoPath(slug: string): string {
  return `/api/public/q/${slug}/logo`;
}

/** Contexte d'écriture système : workspace du quiz publié, aucun utilisateur (ADR 004 §7). */
function writeContextOf(quiz: PublishedQuiz): ContactWriteContext {
  return { workspaceId: quiz.workspaceId, userId: null };
}

/** Quiz au statut `published` et sa dernière version ; `null` dans tous les autres cas (même réponse). */
export async function resolvePublishedQuiz(slug: string): Promise<PublishedQuiz | null> {
  if (!isValidQuizSlug(slug)) return null;
  const [quiz] = await db
    .select({ id: quizzes.id, workspaceId: quizzes.workspaceId, slug: quizzes.slug, sourceId: quizzes.sourceId })
    .from(quizzes)
    .where(and(eq(quizzes.slug, slug), eq(quizzes.status, "published")))
    .limit(1);
  if (!quiz) return null;

  const [version] = await db
    .select({
      id: quizVersions.id,
      number: quizVersions.versionNumber,
      title: quizVersions.title,
      consentVersion: quizVersions.consentVersion,
      content: quizVersions.content,
    })
    .from(quizVersions)
    .where(and(eq(quizVersions.workspaceId, quiz.workspaceId), eq(quizVersions.quizId, quiz.id)))
    .orderBy(desc(quizVersions.versionNumber))
    .limit(1);
  if (!version) return null;
  const content = parseStoredQuizContent(version.content);
  if (!content) {
    log("warn", "public_quiz.invalid_content", { workspaceId: quiz.workspaceId, quizId: quiz.id });
    return null;
  }
  return {
    quizId: quiz.id,
    workspaceId: quiz.workspaceId,
    slug: quiz.slug,
    sourceId: quiz.sourceId,
    version: { ...version, content },
  };
}

/** Lecture publique pour `/q/[slug]` : `null` = page « Ce quiz n'est pas disponible » (404). */
export async function getPublicQuiz(slug: string): Promise<PublicQuizView | null> {
  const quiz = await resolvePublishedQuiz(slug);
  if (!quiz) return null;
  const { isConfigured: _ignored, ...brand } = await loadBrandProfile(quiz.workspaceId, publicLogoPath(quiz.slug));
  return {
    slug: quiz.slug,
    versionId: quiz.version.id,
    title: quiz.version.title,
    ...toPublicContent(quiz.version.content),
    brand,
  };
}

type TrafficColumns = {
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmTerm: string | null;
  utmContent: string | null;
  referrerHost: string | null;
};

function trafficOf(event: Pick<PublicVisitEvent, "utm" | "referrer">): TrafficColumns {
  return {
    utmSource: event.utm?.source ?? null,
    utmMedium: event.utm?.medium ?? null,
    utmCampaign: event.utm?.campaign ?? null,
    utmTerm: event.utm?.term ?? null,
    utmContent: event.utm?.content ?? null,
    referrerHost: referrerHostOf(event.referrer),
  };
}

/** Visite : une par (quiz, session), anonyme. */
export async function recordQuizVisit(quiz: PublishedQuiz, event: PublicVisitEvent): Promise<void> {
  await db
    .insert(quizVisits)
    .values({ workspaceId: quiz.workspaceId, quizId: quiz.quizId, sessionId: event.sessionId, ...trafficOf(event) })
    .onConflictDoNothing({ target: [quizVisits.quizId, quizVisits.sessionId] });
}

/**
 * Démarrage (premier choix de réponse, et à chaque rechargement) : participation `started` liée à la version publiée
 * à cet instant, idempotente par session. Si la participation porte sur une autre version que celle affichée,
 * le contenu public de SA version est joint (reprise sans perturbation après une republication).
 */
export async function startQuizSubmission(
  quiz: PublishedQuiz,
  event: PublicStartEvent,
): Promise<{ versionId: string; content?: PublicQuizContent & { title: string } }> {
  await db
    .insert(quizSubmissions)
    .values({
      workspaceId: quiz.workspaceId,
      quizId: quiz.quizId,
      versionId: quiz.version.id,
      sessionId: event.sessionId,
      ...trafficOf(event),
    })
    .onConflictDoNothing({
      target: [quizSubmissions.quizId, quizSubmissions.sessionId],
      // Prédicat de l'index partiel `quiz_submissions_open_session_uq`
      where: sql.raw("status = 'started'"),
    });

  const [open] = await db
    .select({ versionId: quizSubmissions.versionId })
    .from(quizSubmissions)
    .where(
      and(
        eq(quizSubmissions.workspaceId, quiz.workspaceId),
        eq(quizSubmissions.quizId, quiz.quizId),
        eq(quizSubmissions.sessionId, event.sessionId),
        eq(quizSubmissions.status, "started"),
      ),
    )
    .limit(1);
  // Terminée entre-temps par un appel concurrent : la page reprendra par un nouveau démarrage
  const versionId = open?.versionId ?? quiz.version.id;
  if (versionId === event.renderedVersionId) return { versionId };

  const version =
    versionId === quiz.version.id
      ? quiz.version
      : await loadVersion(db, quiz, versionId).then((v) => v ?? quiz.version);
  return { versionId: version.id, content: { title: version.title, ...toPublicContent(version.content) } };
}

async function loadVersion(
  tx: DbTransaction | typeof db,
  quiz: PublishedQuiz,
  versionId: string,
): Promise<PublishedQuiz["version"] | null> {
  const [row] = await tx
    .select({
      id: quizVersions.id,
      number: quizVersions.versionNumber,
      title: quizVersions.title,
      consentVersion: quizVersions.consentVersion,
      content: quizVersions.content,
    })
    .from(quizVersions)
    .where(
      and(
        eq(quizVersions.workspaceId, quiz.workspaceId),
        eq(quizVersions.quizId, quiz.quizId),
        eq(quizVersions.id, versionId),
      ),
    )
    .limit(1);
  if (!row) return null;
  const content = parseStoredQuizContent(row.content);
  return content ? { ...row, content } : null;
}

/** Délai minimal entre le démarrage et la soumission (anti-robot sans friction). */
export function minimumCompletionDelayMs(questionCount: number): number {
  return Math.max(3000, 1000 * questionCount);
}

export type CompleteFailure =
  /** Aucune participation en cours pour cette session : le client renvoie `start` (409). */
  | "NO_SUBMISSION"
  /** Soumission trop rapide ou champ piège rempli (400, aucune écriture). */
  | "BOT"
  /** Réponses incohérentes avec la version, « connu par » hors des choix (400, aucune écriture). */
  | "INVALID"
  /** Erreur métier inattendue (aucune étape…), journalisée (500, aucune écriture). */
  | "INTERNAL";

export type CompleteOutcome = { ok: true; result: QuizResultView } | { ok: false; reason: CompleteFailure };

class Rollback extends Error {
  constructor(readonly reason: CompleteFailure) {
    super(reason);
  }
}

function heardFromValue(content: QuizContent, value: string | undefined): string | null | undefined {
  const config = content.capture.heardFrom;
  if (!config.enabled || !value) return null;
  if (config.options.includes(value) || config.allowOther) return value;
  return undefined; // invalide
}

/**
 * Soumission, dans UNE transaction (PRD §2.4 « Atomicité ») : participation verrouillée, profil recalculé à partir
 * des seuls identifiants de réponses de SA version, upsert du contact (origine = le quiz pour un nouveau contact,
 * rien d'écrasé sinon), Étiquette du profil (+ `tag_added` si la liaison est créée), Activité `quiz_completed`,
 * consentement tracé, participation terminée. Tout échoue ensemble.
 */
export async function completeQuizSubmission(
  quiz: PublishedQuiz,
  event: PublicCompleteEvent,
): Promise<CompleteOutcome> {
  if (event.website) return { ok: false, reason: "BOT" };
  const ctx = writeContextOf(quiz);
  try {
    const result = await db.transaction(async (tx) => {
      const [submission] = await tx
        .select({
          id: quizSubmissions.id,
          versionId: quizSubmissions.versionId,
          elapsedMs: sql<number>`extract(epoch from (now() - ${quizSubmissions.startedAt})) * 1000`.mapWith(Number),
          utmSource: quizSubmissions.utmSource,
          utmMedium: quizSubmissions.utmMedium,
          utmCampaign: quizSubmissions.utmCampaign,
          utmTerm: quizSubmissions.utmTerm,
          utmContent: quizSubmissions.utmContent,
          referrerHost: quizSubmissions.referrerHost,
        })
        .from(quizSubmissions)
        .where(
          and(
            eq(quizSubmissions.workspaceId, ctx.workspaceId),
            eq(quizSubmissions.quizId, quiz.quizId),
            eq(quizSubmissions.sessionId, event.sessionId),
            eq(quizSubmissions.status, "started"),
          ),
        )
        .limit(1)
        .for("update");
      if (!submission) throw new Rollback("NO_SUBMISSION");

      const version = await loadVersion(tx, quiz, submission.versionId);
      if (!version) throw new Error("submission_version_unreadable");
      if (submission.elapsedMs < minimumCompletionDelayMs(version.content.questions.length)) {
        throw new Rollback("BOT");
      }

      const computed = computeResult(version.content, event.answerIds);
      if (!computed.ok) throw new Rollback("INVALID");
      const profile = version.content.profiles.find((candidate) => candidate.id === computed.profileId);
      if (!profile) throw new Rollback("INVALID");
      const heardFrom = heardFromValue(version.content, event.heardFrom);
      if (heardFrom === undefined) throw new Rollback("INVALID");

      const now = new Date();
      const consentSource = `Quiz : ${version.title}`.slice(0, 100);
      const upsert = await upsertContactInTx(
        tx,
        ctx,
        {
          email: event.email,
          firstName: event.firstName ? event.firstName : null,
          lastName: null,
          phone: null,
          sourceId: quiz.sourceId ?? undefined,
          consentAt: event.consent ? now : undefined,
          consentSource: event.consent ? consentSource : null,
        },
        { origin: "quiz", quizId: quiz.quizId },
      );
      if (!upsert.success) {
        log("error", "public_quiz.upsert_refused", {
          workspaceId: ctx.workspaceId,
          quizId: quiz.quizId,
          code: upsert.code ?? "INTERNAL",
        });
        throw new Rollback("INTERNAL");
      }
      const contactId = upsert.data.id;

      // Étiquette du profil, relue DANS le workspace ; supprimée entre-temps : ignorée, la soumission aboutit
      if (profile.tagId) {
        const [tag] = await tx
          .select({ id: tags.id, name: tags.name })
          .from(tags)
          .where(and(eq(tags.workspaceId, ctx.workspaceId), eq(tags.id, profile.tagId)))
          .limit(1);
        if (tag) {
          const linked = await tx
            .insert(contactTags)
            .values({ workspaceId: ctx.workspaceId, contactId, tagId: tag.id })
            .onConflictDoNothing()
            .returning({ tagId: contactTags.tagId });
          if (linked.length > 0) {
            await tx.insert(interactions).values({
              workspaceId: ctx.workspaceId,
              contactId,
              type: "tag_added",
              metadata: { tagId: tag.id, tagName: tag.name },
              createdBy: null,
            });
          }
        } else {
          log("warn", "public_quiz.profile_tag_missing", { workspaceId: ctx.workspaceId, quizId: quiz.quizId });
        }
      }

      const utm = {
        source: submission.utmSource ?? event.utm?.source ?? null,
        medium: submission.utmMedium ?? event.utm?.medium ?? null,
        campaign: submission.utmCampaign ?? event.utm?.campaign ?? null,
        term: submission.utmTerm ?? event.utm?.term ?? null,
        content: submission.utmContent ?? event.utm?.content ?? null,
      };
      const hasUtm = Object.values(utm).some((value) => value !== null);
      const referrerHost = submission.referrerHost ?? referrerHostOf(event.referrer);

      await tx.insert(interactions).values({
        workspaceId: ctx.workspaceId,
        contactId,
        type: "quiz_completed",
        content: null,
        metadata: {
          quizId: quiz.quizId,
          quizTitle: version.title,
          versionId: version.id,
          versionNumber: version.number,
          submissionId: submission.id,
          profileId: profile.id,
          profileName: profile.name,
          answers: buildAnswerSnapshot(version.content, computed.answers),
          heardFrom,
          utm: hasUtm ? utm : null,
          referrerHost,
          consent: {
            given: event.consent,
            at: event.consent ? now.toISOString() : null,
            textVersion: version.consentVersion,
            text: version.content.capture.consentLabel,
          },
        },
        createdBy: null,
      });

      await tx
        .update(quizSubmissions)
        // Horloge de la base (comme `started_at`) : `completed_at` est comparé à la période des statistiques
        .set({ status: "completed", profileId: profile.id, heardFrom, completedAt: sql`now()` })
        .where(and(eq(quizSubmissions.workspaceId, ctx.workspaceId), eq(quizSubmissions.id, submission.id)));

      log("info", "public_quiz.completed", {
        workspaceId: ctx.workspaceId,
        quizId: quiz.quizId,
        created: upsert.data.created,
      });
      return buildResultView(profile);
    });
    return { ok: true, result };
  } catch (e) {
    if (e instanceof Rollback) return { ok: false, reason: e.reason };
    log("error", "public_quiz.complete_failed", {
      workspaceId: ctx.workspaceId,
      quizId: quiz.quizId,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return { ok: false, reason: "INTERNAL" };
  }
}
