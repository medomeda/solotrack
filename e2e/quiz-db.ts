// Préparation des parcours « Quiz public » : le quiz est créé et publié par les VRAIS services (mêmes contrôles de
// publication que le constructeur), sur la base de TEST uniquement (garde-fou `assertTestDatabaseUrl`).
// Les services lisent `DATABASE_URL` à leur chargement : `use-test-database` doit rester le PREMIER import.
import "./use-test-database";

import type { Pool } from "pg";

import type { QuizCapture } from "../src/server/schemas/quiz-content";
import { updateBrandProfile } from "../src/server/services/brand-profile";
import { createQuiz, publishQuiz, updateQuizDraft } from "../src/server/services/quizzes";
import { publishableContent, rangesContent } from "../src/test/quiz-fixtures";
import { withPool } from "./segmentation-db";

export type PublishedQuizSetup = {
  quizId: string;
  slug: string;
  title: string;
  questions: { text: string; answers: { a: string; b: string } }[];
};

/**
 * Crée, remplit et publie un quiz de 2 questions (« Bâtisseuse » / « Visionnaire ») dans le workspace de `email`.
 * `capture` surcharge la capture (moment, champs, champs complémentaires) ; par défaut, avant le résultat avec
 * « Comment nous avez-vous connu ? ».
 * `ranges` : quiz en mode « par plage de score » (ADR 006) ; scores possibles 3 à 10 : choisir toujours « a » donne
 * 3 / 10 (Bâtisseuse, plage 3 à 6), toujours « b » donne 10 / 10 (Visionnaire, plage 7 à 10). `showScore` : l'affiche.
 */
export async function createPublishedQuizFor(
  email: string,
  title: string,
  capture: Partial<QuizCapture> = {},
  ranges?: { showScore: boolean },
): Promise<PublishedQuizSetup> {
  const { ctx, tagIds } = await withPool(async (pool) => {
    const { rows } = await pool.query<{ user_id: string; workspace_id: string }>(
      `SELECT u.id AS user_id, m.organization_id AS workspace_id FROM "user" u JOIN "member" m ON m.user_id = u.id
       WHERE u.email = $1 LIMIT 1`,
      [email],
    );
    const row = rows[0];
    if (!row) throw new Error("Utilisateur E2E introuvable");
    const tags = await pool.query<{ id: string }>(`SELECT id FROM tags WHERE workspace_id = $1 ORDER BY name`, [
      row.workspace_id,
    ]);
    return {
      ctx: { userId: row.user_id, workspaceId: row.workspace_id, role: "admin" as const },
      tagIds: tags.rows.map((tag) => tag.id),
    };
  });

  const brand = await updateBrandProfile(ctx, { displayName: "Atelier E2E", color: "menthe" });
  if (!brand.success) throw new Error("Profil de marque E2E non enregistré");

  const created = await createQuiz(ctx, { title });
  if (!created.success) throw new Error("Quiz E2E non créé");
  const fixture = publishableContent(tagIds);
  const base = ranges ? rangesContent(fixture.content, { showScore: ranges.showScore }) : fixture.content;
  const content = {
    ...base,
    capture: {
      ...base.capture,
      heardFrom: { enabled: true, options: ["Instagram", "Facebook"], allowOther: true },
      ...capture,
    },
  };
  const saved = await updateQuizDraft(ctx, { quizId: created.data.id, content });
  if (!saved.success) throw new Error("Quiz E2E non enregistré");
  const published = await publishQuiz(ctx, created.data.id);
  if (!published.success || published.data.status !== "published") throw new Error("Quiz E2E non publié");

  return {
    quizId: created.data.id,
    slug: created.data.slug,
    title,
    questions: content.questions.map((question) => ({
      text: question.text,
      answers: { a: question.answers[0]?.text ?? "", b: question.answers[1]?.text ?? "" },
    })),
  };
}

/** Ferme le pool ouvert par `@/lib/db` lors de l'import des services. */
export async function closeServicesPool(): Promise<void> {
  const holder = globalThis as unknown as { pool?: Pool };
  await holder.pool?.end();
  holder.pool = undefined;
}

/** Supprime le quiz (versions, visites, participations en cascade) ; contacts et Activités restent (resetContacts). */
export async function removeQuiz(quizId: string): Promise<void> {
  await withPool(async (pool) => {
    await pool.query(`DELETE FROM quizzes WHERE id = $1`, [quizId]);
  });
}

/** Vide les compteurs de limitation de débit publics (base de test uniquement). */
export async function resetPublicRateLimits(): Promise<void> {
  await withPool(async (pool) => {
    await pool.query(`DELETE FROM public_rate_limits`);
  });
}

export type QuizContactRow = { contactId: string; consentAt: string | null; metadata: Record<string, unknown> };

/** Contact créé par le quiz et metadata de son Activité `quiz_completed`. */
export async function quizCompletionOf(email: string, contactEmail: string): Promise<QuizContactRow | null> {
  return withPool(async (pool) => {
    const { rows } = await pool.query<{ id: string; consent_at: Date | null; metadata: Record<string, unknown> }>(
      `SELECT c.id, c.consent_at, i.metadata FROM contacts c
       JOIN interactions i ON i.contact_id = c.id AND i.workspace_id = c.workspace_id AND i.type = 'quiz_completed'
       WHERE c.email = $2 AND c.workspace_id IN (
         SELECT m.organization_id FROM "member" m JOIN "user" u ON u.id = m.user_id WHERE u.email = $1
       ) LIMIT 1`,
      [email, contactEmail],
    );
    const row = rows[0];
    return row
      ? { contactId: row.id, consentAt: row.consent_at ? row.consent_at.toISOString() : null, metadata: row.metadata }
      : null;
  });
}

/** Nom de l'Étiquette ajoutée au contact par le quiz (Activité `tag_added`), `null` sinon. */
export async function quizTagNameOf(email: string, contactEmail: string): Promise<string | null> {
  return withPool(async (pool) => {
    const { rows } = await pool.query<{ tag_name: string }>(
      `SELECT i.metadata->>'tagName' AS tag_name FROM contacts c
       JOIN interactions i ON i.contact_id = c.id AND i.workspace_id = c.workspace_id AND i.type = 'tag_added'
       WHERE c.email = $2 AND c.workspace_id IN (
         SELECT m.organization_id FROM "member" m JOIN "user" u ON u.id = m.user_id WHERE u.email = $1
       ) LIMIT 1`,
      [email, contactEmail],
    );
    return rows[0]?.tag_name ?? null;
  });
}

export type QuizSubmissionState = { status: string; isCaptured: boolean; answerCount: number };

/** Participations du quiz (état, capture, nombre de réponses figées), plus anciennes d'abord. */
export async function quizSubmissionsOf(quizId: string): Promise<QuizSubmissionState[]> {
  return withPool(async (pool) => {
    const { rows } = await pool.query<{ status: string; is_captured: boolean; answer_count: number | null }>(
      `SELECT status, captured_at IS NOT NULL AS is_captured, cardinality(answer_ids) AS answer_count
       FROM quiz_submissions WHERE quiz_id = $1 ORDER BY started_at`,
      [quizId],
    );
    return rows.map((row) => ({ status: row.status, isCaptured: row.is_captured, answerCount: row.answer_count ?? 0 }));
  });
}

/** Activités écrites par le quiz (`quiz_completed` et `contact_created` d'origine quiz), tous contacts confondus. */
export async function quizActivityCountOf(quizId: string): Promise<number> {
  return withPool(async (pool) => {
    const { rows } = await pool.query<{ count: string }>(
      `SELECT count(*) FROM interactions WHERE metadata->>'quizId' = $1`,
      [quizId],
    );
    return Number(rows[0]?.count ?? 0);
  });
}

/**
 * Délai entre la fin du quiz et la capture d'une participation, mesuré par la base (horloge du conteneur, qui
 * peut dériver de celle de Node) ; `null` si non capturée.
 */
export async function captureDelaySecondsOf(quizId: string): Promise<number | null> {
  return withPool(async (pool) => {
    const { rows } = await pool.query<{ seconds: string | null }>(
      `SELECT extract(epoch from (captured_at - completed_at)) AS seconds FROM quiz_submissions
       WHERE quiz_id = $1 AND captured_at IS NOT NULL ORDER BY captured_at DESC LIMIT 1`,
      [quizId],
    );
    const seconds = rows[0]?.seconds;
    return seconds === null || seconds === undefined ? null : Number(seconds);
  });
}

/** Fiche du contact (champs remplis par la capture). */
export async function contactFieldsOf(
  email: string,
  contactEmail: string,
): Promise<{ firstName: string | null; lastName: string | null; phone: string | null } | null> {
  return withPool(async (pool) => {
    const { rows } = await pool.query<{ first_name: string | null; last_name: string | null; phone: string | null }>(
      `SELECT c.first_name, c.last_name, c.phone FROM contacts c
       WHERE c.email = $2 AND c.workspace_id IN (
         SELECT m.organization_id FROM "member" m JOIN "user" u ON u.id = m.user_id WHERE u.email = $1
       ) LIMIT 1`,
      [email, contactEmail],
    );
    const row = rows[0];
    return row ? { firstName: row.first_name, lastName: row.last_name, phone: row.phone } : null;
  });
}
