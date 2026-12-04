// Accès direct à la base de TEST pour les parcours « Séquences » (épic 3.1) : Étiquette déclencheur, inscriptions,
// messages. Garde-fou `assertTestDatabaseUrl` (via `withPool`) : jamais la base de développement.
import { withPool, workspaceIdOf } from "./segmentation-db";

/** Préfixe des Étiquettes créées par ces tests (supprimées au nettoyage). */
export const E2E_SEQUENCE_TAG_PREFIX = "E2E séquence";

/** Supprime les Séquences du workspace de test (cascade) et les Étiquettes créées par ces tests. */
export async function resetSequences(email: string): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(`DELETE FROM email_messages WHERE workspace_id = $1 AND sequence_id IS NOT NULL`, [ws]);
    await pool.query(`DELETE FROM email_sequences WHERE workspace_id = $1`, [ws]);
    await pool.query(`DELETE FROM tags WHERE workspace_id = $1 AND name LIKE $2`, [ws, `${E2E_SEQUENCE_TAG_PREFIX}%`]);
  });
}

/** Crée une Étiquette du workspace de test ; renvoie son identifiant. */
export async function createTag(email: string, name: string): Promise<string> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ id: string }>(
      `INSERT INTO tags (workspace_id, name) VALUES ($1, $2) RETURNING id`,
      [ws, name],
    );
    const id = rows[0]?.id;
    if (!id) throw new Error("Étiquette de test non créée");
    return id;
  });
}

export type EnrollmentState = { status: string; exitReason: string | null } | null;

/** Inscription d'un contact (par adresse) à la Séquence (par identifiant), ou `null`. */
export async function enrollmentOf(email: string, sequenceId: string, contactEmail: string): Promise<EnrollmentState> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ status: string; exit_reason: string | null }>(
      `SELECT e.status, e.exit_reason FROM email_sequence_enrollments e
       JOIN contacts c ON c.workspace_id = e.workspace_id AND c.id = e.contact_id
       WHERE e.workspace_id = $1 AND e.sequence_id = $2 AND c.email = $3`,
      [ws, sequenceId, contactEmail],
    );
    const row = rows[0];
    return row ? { status: row.status, exitReason: row.exit_reason } : null;
  });
}

/** Messages de Séquence d'un contact, par statut (ex. `sent`), ou tous si `status` est absent. */
export async function sequenceMessagesOf(email: string, contactEmail: string, status?: string): Promise<number> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM email_messages m
       JOIN contacts c ON c.workspace_id = m.workspace_id AND c.id = m.contact_id
       WHERE m.workspace_id = $1 AND m.kind = 'sequence' AND c.email = $2 AND ($3::text IS NULL OR m.status = $3)`,
      [ws, contactEmail, status ?? null],
    );
    return rows[0]?.n ?? 0;
  });
}

/** Statut et motif de pause d'une Séquence. */
export async function sequenceStateOf(
  email: string,
  sequenceId: string,
): Promise<{ status: string; pausedReason: string | null } | null> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ status: string; paused_reason: string | null }>(
      `SELECT status, paused_reason FROM email_sequences WHERE workspace_id = $1 AND id = $2`,
      [ws, sequenceId],
    );
    const row = rows[0];
    return row ? { status: row.status, pausedReason: row.paused_reason } : null;
  });
}
