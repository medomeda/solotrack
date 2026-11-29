// Préparation des parcours « Quiz public » : le quiz est créé et publié par les VRAIS services (mêmes contrôles de
// publication que le constructeur), sur la base de TEST uniquement (garde-fou `assertTestDatabaseUrl`).
// Les services lisent `DATABASE_URL` à leur chargement : `use-test-database` doit rester le PREMIER import.
import "./use-test-database";

import type { Pool } from "pg";

import { updateBrandProfile } from "../src/server/services/brand-profile";
import { createQuiz, publishQuiz, updateQuizDraft } from "../src/server/services/quizzes";
import { publishableContent } from "../src/test/quiz-fixtures";
import { withPool } from "./segmentation-db";

export type PublishedQuizSetup = {
  quizId: string;
  slug: string;
  title: string;
  questions: { text: string; answers: { a: string; b: string } }[];
};

/** Crée, remplit et publie un quiz de 2 questions (« Bâtisseuse » / « Visionnaire ») dans le workspace de `email`. */
export async function createPublishedQuizFor(email: string, title: string): Promise<PublishedQuizSetup> {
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
  const content = {
    ...fixture.content,
    capture: {
      ...fixture.content.capture,
      heardFrom: { enabled: true, options: ["Instagram", "Facebook"], allowOther: true },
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
