/**
 * Page publique du quiz (spec Phase 2 §7, ADR 004 §4 et §7) : SEUL endroit où un contexte d'écriture système
 * (`userId: null`) est construit, à partir du workspace LU DANS LA LIGNE DU QUIZ PUBLIÉ. Aucune entrée du navigateur
 * ne porte de workspace ; slug inconnu, brouillon, dépublié et archivé sont indiscernables (`null`).
 * À n'importer que côté serveur (route API, composant serveur de `/q/[slug]`).
 */
import { and, desc, eq, isNull, sql } from "drizzle-orm";

import {
  contactTags,
  emailSettings,
  interactions,
  quizSubmissions,
  quizVersions,
  quizVisits,
  quizzes,
  tags,
} from "@/db/schema";
import { normalizeCampaign, resolveChannel } from "@/lib/channel";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import {
  buildAnswerSnapshot,
  buildResultView,
  buildScoreSnapshot,
  type CaptureContactData,
  computeResult,
  isResultLocked,
  isValidQuizSlug,
  type PublicQuizContent,
  type QuizAnswerChoice,
  type QuizProfileScores,
  type QuizResultView,
  resultScoreOf,
  toPublicContent,
  validateCaptureInput,
} from "@/lib/quiz-engine";
import {
  type PublicCaptureEvent,
  type PublicCompleteEvent,
  type PublicStartEvent,
  type PublicVisitEvent,
  referrerHostOf,
} from "@/server/schemas/public-quiz";
import { parseStoredQuizContent, type QuizContent, type QuizProfile } from "@/server/schemas/quiz-content";
import { type BrandProfileView, loadBrandProfile } from "@/server/services/brand-profile";
import { type ContactWriteContext, type DbTransaction, upsertContactInTx } from "@/server/services/contacts";
import { getOwnHosts } from "@/server/services/own-hosts";
import { enrollOnQuizCompletedInTx, enrollOnTagLinkedInTx } from "@/server/services/sequence-enrollment";

/** Quiz publié résolu depuis son adresse : version servie = la plus récente. */
export type PublishedQuiz = {
  quizId: string;
  workspaceId: string;
  slug: string;
  sourceId: string | null;
  version: {
    id: string;
    number: number;
    title: string;
    consentVersion: number;
    content: QuizContent;
    /** Date de création (= publication) de la version : sert la porte du texte de consentement (ADR 008 §3). */
    createdAt: Date;
  };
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
      createdAt: quizVersions.createdAt,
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
      createdAt: quizVersions.createdAt,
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
  /** Réponses incohérentes avec la version, coordonnées absentes / présentes à tort ou non conformes (400). */
  | "INVALID"
  /** Erreur métier inattendue (aucune étape…), journalisée (500, aucune écriture). */
  | "INTERNAL";

export type CompleteOutcome =
  /** `submissionId` : renseigné dans les modes « après le résultat » (capture différée), nul sinon. */
  | { ok: true; result: QuizResultView; submissionId: string | null; enrolled: number }
  | { ok: false; reason: CompleteFailure };

export type CaptureFailure =
  /** Participation introuvable, d'une autre session, non terminée, déjà capturée ou terminée depuis plus de 24 h (409). */
  | "NOT_CAPTURABLE"
  /** Champ piège rempli ou capture moins de 2 s après la fin (400, aucune écriture). */
  | "BOT"
  /** Version capturée avant le résultat, coordonnées non conformes à la configuration de la version (400). */
  | "INVALID"
  | "INTERNAL";

/** `enrolled` : inscriptions aux Séquences créées par la capture (> 0 : la route lance la file via `after()`). */
export type CaptureOutcome =
  | { ok: true; result: QuizResultView; enrolled: number }
  | { ok: false; reason: CaptureFailure };

/** Délai minimal entre la fin du quiz et la capture différée (anti-robot). */
export const CAPTURE_MIN_DELAY_MS = 2000;
/** Fenêtre de la capture différée : au-delà, le lien de capture est expiré (409). */
export const CAPTURE_MAX_DELAY_MS = 24 * 60 * 60 * 1000;

class Rollback<R extends string> extends Error {
  constructor(readonly reason: R) {
    super(reason);
  }
}

type LoadedVersion = PublishedQuiz["version"];

/** Participation au moment de l'écriture de la capture (colonnes de trafic figées au démarrage). */
type SubmissionTraffic = {
  id: string;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmTerm: string | null;
  utmContent: string | null;
  referrerHost: string | null;
};

const submissionTrafficColumns = {
  id: quizSubmissions.id,
  utmSource: quizSubmissions.utmSource,
  utmMedium: quizSubmissions.utmMedium,
  utmCampaign: quizSubmissions.utmCampaign,
  utmTerm: quizSubmissions.utmTerm,
  utmContent: quizSubmissions.utmContent,
  referrerHost: quizSubmissions.referrerHost,
};

/** Horloge de la base, constante dans la transaction (= `now()` des écritures qui suivent). */
const dbNow = sql`now()`.mapWith(quizSubmissions.completedAt);

/**
 * Écriture de la capture (spec §7, C1 à C4), commune aux deux moments, DANS la transaction de l'appelant :
 * upsert du contact (rien d'écrasé ; un champ masqué n'est jamais transmis), Étiquette du profil (+ `tag_added` si la
 * liaison est créée), consentement, Activité `quiz_completed` reconstruite depuis les réponses figées.
 * La mise à jour de `captured_at` (C5) reste à l'appelant.
 */
async function writeCaptureInTx(
  tx: DbTransaction,
  quiz: PublishedQuiz,
  args: {
    version: LoadedVersion;
    submission: SubmissionTraffic;
    profile: QuizProfile;
    computed: {
      answers: QuizAnswerChoice[];
      scores: QuizProfileScores;
      totalScore: number | null;
      maxScore: number | null;
    };
    data: CaptureContactData;
    completedAt: Date;
    capturedAt: Date;
    /** Trafic de secours (événement `complete`), si la participation n'en porte pas. */
    fallbackTraffic?: Pick<PublicVisitEvent, "utm" | "referrer">;
  },
): Promise<{ created: boolean; enrolled: number }> {
  const { version, submission, profile, computed, data, completedAt, capturedAt, fallbackTraffic } = args;
  let enrolled = 0;
  const ctx = writeContextOf(quiz);
  const consentSource = `Quiz : ${version.title}`.slice(0, 100);
  // Mode de calcul de CETTE version : en mode « ranges », le score remplace les points par profil (jeu inactif, ADR 006 §7)
  const isRanges = version.content.scoring.mode === "ranges";

  // Trafic du passage : colonnes figées de la participation, à défaut événement de secours (`complete`)
  const utm = {
    source: submission.utmSource ?? fallbackTraffic?.utm?.source ?? null,
    medium: submission.utmMedium ?? fallbackTraffic?.utm?.medium ?? null,
    campaign: submission.utmCampaign ?? fallbackTraffic?.utm?.campaign ?? null,
    term: submission.utmTerm ?? fallbackTraffic?.utm?.term ?? null,
    content: submission.utmContent ?? fallbackTraffic?.utm?.content ?? null,
  };
  const hasUtm = Object.values(utm).some((value) => value !== null);
  const referrerHost = submission.referrerHost ?? referrerHostOf(fallbackTraffic?.referrer);

  // Canal du passage (ADR 007 §3) : calculé UNE fois, avant l'upsert. Il n'est écrit sur le contact qu'à sa création ;
  // pour un contact existant il ne sert qu'à l'Activité (le nouveau passage reste lisible dans le fil).
  const resolution = resolveChannel({
    utmSource: utm.source,
    utmMedium: utm.medium,
    referrerHost,
    heardFrom: data.heardFrom,
    ownHosts: getOwnHosts(),
  });
  const campaign = normalizeCampaign(utm.campaign);

  // Porte du texte de consentement (ADR 008 §3) : une case cochée n'accorde un consentement valide que si la version
  // du quiz a été publiée APRÈS la date où l'admin a confirmé avoir revu le texte ; sinon la preuve est écrite mais le
  // statut reste « inconnu » (le texte par défaut ne promet pas d'e-mail marketing).
  const [settings] = await tx
    .select({ quizConsentReviewedAt: emailSettings.quizConsentReviewedAt })
    .from(emailSettings)
    .where(eq(emailSettings.workspaceId, ctx.workspaceId))
    .limit(1);
  const reviewedAt = settings?.quizConsentReviewedAt ?? null;
  const isConsentGated = !(reviewedAt && version.createdAt.getTime() > reviewedAt.getTime());

  // C1. Contact : nouveau -> Prospect, première Étape, Origine du quiz ; existant -> champs vides complétés seulement
  const upsert = await upsertContactInTx(
    tx,
    ctx,
    {
      email: data.email,
      firstName: data.firstName,
      lastName: data.lastName,
      phone: data.phone,
      sourceId: quiz.sourceId ?? undefined,
      consentAt: data.consent ? capturedAt : undefined,
      consentSource: data.consent ? consentSource : null,
    },
    { origin: "quiz", quizId: quiz.quizId },
    { channel: resolution.channel, campaign, isDeclared: resolution.isDeclared },
    { method: "quiz", textVersion: version.consentVersion, gated: isConsentGated },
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

  // C2. Étiquette du profil, relue DANS le workspace ; supprimée entre-temps : ignorée, la capture aboutit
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
        // Séquences « Étiquette ajoutée » (profil du quiz), même transaction (ADR 009 §2)
        enrolled += (await enrollOnTagLinkedInTx(tx, ctx.workspaceId, tag.id, [contactId])).enrolled;
      }
    } else {
      log("warn", "public_quiz.profile_tag_missing", { workspaceId: ctx.workspaceId, quizId: quiz.quizId });
    }
  }

  // C3 + C4. Activité : preuve du consentement, réponses et points reconstruits côté serveur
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
      scoringMode: version.content.scoring.mode,
      totalScore: isRanges ? computed.totalScore : null,
      maxScore: isRanges ? computed.maxScore : null,
      profileScores: isRanges ? [] : buildScoreSnapshot(version.content, computed.scores),
      extraFields: data.extraFields,
      captureMode: version.content.capture.mode,
      completedAt: completedAt.toISOString(),
      capturedAt: capturedAt.toISOString(),
      heardFrom: data.heardFrom,
      utm: hasUtm ? utm : null,
      referrerHost,
      channel: resolution.channel,
      channelDeclared: resolution.isDeclared,
      campaign,
      consent: {
        given: data.consent,
        at: data.consent ? capturedAt.toISOString() : null,
        textVersion: version.consentVersion,
        text: version.content.capture.consentLabel,
      },
    },
    createdBy: null,
  });

  // Séquences « quiz terminé » : l'événement est la capture (en mode « après le résultat », la capture différée)
  enrolled += (await enrollOnQuizCompletedInTx(tx, ctx.workspaceId, quiz.quizId, contactId)).enrolled;

  return { created: upsert.data.created, enrolled };
}

/**
 * Fin du quiz, dans UNE transaction : participation `started` verrouillée, délai anti-robot, profil recalculé à partir
 * des seuls identifiants de réponses de SA version, réponses figées (`answer_ids`), participation terminée.
 * - Mode « avant le résultat » : `contact` exigé ; capture écrite dans la même transaction (`captured_at = completed_at`).
 * - Modes « après le résultat » : `contact` refusé ; AUCUNE écriture CRM ; `submissionId` renvoyé pour la capture.
 * Tout échoue ensemble.
 */
export async function completeQuizSubmission(
  quiz: PublishedQuiz,
  event: PublicCompleteEvent,
): Promise<CompleteOutcome> {
  if (event.website) return { ok: false, reason: "BOT" };
  const ctx = writeContextOf(quiz);
  try {
    const outcome = await db.transaction(async (tx) => {
      const [submission] = await tx
        .select({
          ...submissionTrafficColumns,
          versionId: quizSubmissions.versionId,
          elapsedMs: sql<number>`extract(epoch from (now() - ${quizSubmissions.startedAt})) * 1000`.mapWith(Number),
          now: dbNow,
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
      if (!submission) throw new Rollback<CompleteFailure>("NO_SUBMISSION");

      const version = await loadVersion(tx, quiz, submission.versionId);
      if (!version) throw new Error("submission_version_unreadable");
      if (submission.elapsedMs < minimumCompletionDelayMs(version.content.questions.length)) {
        throw new Rollback<CompleteFailure>("BOT");
      }

      const computed = computeResult(version.content, event.answerIds);
      if (!computed.ok) throw new Rollback<CompleteFailure>("INVALID");
      const profile = version.content.profiles.find((candidate) => candidate.id === computed.profileId);
      if (!profile) throw new Rollback<CompleteFailure>("INVALID");

      const { mode } = version.content.capture;
      const isBefore = mode === "before_result";
      // Contact exigé avant le résultat, refusé après (la capture différée passe par l'événement `capture`)
      if (isBefore !== (event.contact !== undefined)) throw new Rollback<CompleteFailure>("INVALID");
      let data: CaptureContactData | null = null;
      if (event.contact) {
        const checked = validateCaptureInput(version.content.capture, event.contact);
        if (!checked.ok) throw new Rollback<CompleteFailure>("INVALID");
        data = checked.data;
      }

      const answerIds = computed.answers.map((choice) => choice.answerId);
      const completedAt = submission.now;
      let created: boolean | null = null;
      let enrolled = 0;
      if (data) {
        ({ created, enrolled } = await writeCaptureInTx(tx, quiz, {
          version,
          submission,
          profile,
          computed,
          data,
          completedAt,
          capturedAt: completedAt,
          fallbackTraffic: event,
        }));
      }

      await tx
        .update(quizSubmissions)
        // Horloge de la base (comme `started_at`) : comparée à la période des statistiques
        .set({
          status: "completed",
          profileId: profile.id,
          answerIds,
          completedAt: sql`now()`,
          ...(data ? { capturedAt: sql`now()`, heardFrom: data.heardFrom } : {}),
        })
        .where(and(eq(quizSubmissions.workspaceId, ctx.workspaceId), eq(quizSubmissions.id, submission.id)));

      log("info", "public_quiz.completed", {
        workspaceId: ctx.workspaceId,
        quizId: quiz.quizId,
        captureMode: mode,
        ...(created !== null ? { created } : {}),
      });
      return {
        // Le score accompagne titre et texte : jamais verrouillé par la capture obligatoire (ADR 006 §6)
        result: buildResultView(profile, {
          isLocked: isResultLocked(mode),
          score: resultScoreOf(version.content, computed),
        }),
        submissionId: isBefore ? null : submission.id,
        enrolled,
      };
    });
    return { ok: true, ...outcome };
  } catch (e) {
    if (e instanceof Rollback) return { ok: false, reason: e.reason as CompleteFailure };
    log("error", "public_quiz.complete_failed", {
      workspaceId: ctx.workspaceId,
      quizId: quiz.quizId,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return { ok: false, reason: "INTERNAL" };
  }
}

/**
 * Capture différée (modes « après le résultat », spec §7), dans UNE transaction : participation de (workspace du quiz,
 * quiz, session, identifiant) terminée et non capturée, verrouillée `FOR UPDATE` ; terminée depuis 2 s à 24 h ;
 * coordonnées validées contre la configuration de SA version ; écriture de la capture (C1 à C4) ; enfin
 * `captured_at = now()` conditionné à `captured_at is null` : une seule capture par participation.
 */
export async function captureQuizSubmission(quiz: PublishedQuiz, event: PublicCaptureEvent): Promise<CaptureOutcome> {
  if (event.website) return { ok: false, reason: "BOT" };
  const ctx = writeContextOf(quiz);
  try {
    const result = await db.transaction(async (tx) => {
      const [submission] = await tx
        .select({
          ...submissionTrafficColumns,
          versionId: quizSubmissions.versionId,
          profileId: quizSubmissions.profileId,
          answerIds: quizSubmissions.answerIds,
          completedAt: quizSubmissions.completedAt,
          sinceCompletionMs: sql<number>`extract(epoch from (now() - ${quizSubmissions.completedAt})) * 1000`.mapWith(
            Number,
          ),
          now: dbNow,
        })
        .from(quizSubmissions)
        .where(
          and(
            eq(quizSubmissions.workspaceId, ctx.workspaceId),
            eq(quizSubmissions.quizId, quiz.quizId),
            eq(quizSubmissions.sessionId, event.sessionId),
            eq(quizSubmissions.id, event.submissionId),
            eq(quizSubmissions.status, "completed"),
            isNull(quizSubmissions.capturedAt),
          ),
        )
        .limit(1)
        .for("update");
      // Introuvable, autre session, autre quiz, déjà capturée : même réponse (rien d'observable hors de la session)
      if (!submission?.completedAt) throw new Rollback<CaptureFailure>("NOT_CAPTURABLE");
      if (submission.sinceCompletionMs < CAPTURE_MIN_DELAY_MS) throw new Rollback<CaptureFailure>("BOT");
      if (submission.sinceCompletionMs > CAPTURE_MAX_DELAY_MS) throw new Rollback<CaptureFailure>("NOT_CAPTURABLE");

      const version = await loadVersion(tx, quiz, submission.versionId);
      if (!version) throw new Error("submission_version_unreadable");
      if (version.content.capture.mode === "before_result") throw new Rollback<CaptureFailure>("INVALID");
      const checked = validateCaptureInput(version.content.capture, event.contact);
      if (!checked.ok) throw new Rollback<CaptureFailure>("INVALID");

      // Réponses figées à la fin du quiz : jamais renvoyées par le navigateur
      const computed = computeResult(version.content, submission.answerIds ?? []);
      const profile = version.content.profiles.find((candidate) => candidate.id === submission.profileId);
      if (!computed.ok || !profile) throw new Error("submission_answers_unreadable");

      const { created, enrolled } = await writeCaptureInTx(tx, quiz, {
        version,
        submission,
        profile,
        computed,
        data: checked.data,
        completedAt: submission.completedAt,
        capturedAt: submission.now,
      });

      // C5. Une seule capture par participation
      const updated = await tx
        .update(quizSubmissions)
        .set({ capturedAt: sql`now()`, heardFrom: checked.data.heardFrom })
        .where(
          and(
            eq(quizSubmissions.workspaceId, ctx.workspaceId),
            eq(quizSubmissions.id, submission.id),
            isNull(quizSubmissions.capturedAt),
          ),
        )
        .returning({ id: quizSubmissions.id });
      if (updated.length === 0) throw new Rollback<CaptureFailure>("NOT_CAPTURABLE");

      log("info", "public_quiz.captured", { workspaceId: ctx.workspaceId, quizId: quiz.quizId, created });
      // Score recalculé depuis `answer_ids` et la version : identique à celui du résultat initial
      return {
        view: buildResultView(profile, { isLocked: false, score: resultScoreOf(version.content, computed) }),
        enrolled,
      };
    });
    return { ok: true, result: result.view, enrolled: result.enrolled };
  } catch (e) {
    if (e instanceof Rollback) return { ok: false, reason: e.reason as CaptureFailure };
    log("error", "public_quiz.capture_failed", {
      workspaceId: ctx.workspaceId,
      quizId: quiz.quizId,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return { ok: false, reason: "INTERNAL" };
  }
}
