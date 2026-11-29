// Accès direct à la base de TEST (blm_test) pour remettre à zéro les données du module Quiz entre deux tests.
// Garde-fou `assertTestDatabaseUrl` (via withPool) : jamais la base de développement.
import { withPool, workspaceIdOf } from "./segmentation-db";

/** Préfixe des Étiquettes créées par ces tests (supprimées au nettoyage). */
export const E2E_TAG_PREFIX = "E2E quiz";

/**
 * Supprime les quiz du workspace de test (versions, visites et participations partent en cascade), puis les Origines
 * « Quiz : … » devenues orphelines, le profil de marque et les Étiquettes créées par ces tests.
 */
export async function resetQuizzes(email: string): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(`DELETE FROM contacts WHERE workspace_id = $1`, [ws]);
    await pool.query(`DELETE FROM quizzes WHERE workspace_id = $1`, [ws]);
    await pool.query(`DELETE FROM sources WHERE workspace_id = $1 AND type = 'quiz'`, [ws]);
    await pool.query(`DELETE FROM brand_profiles WHERE workspace_id = $1`, [ws]);
    await pool.query(`DELETE FROM tags WHERE workspace_id = $1 AND name LIKE $2`, [ws, `${E2E_TAG_PREFIX}%`]);
    // Compteurs de la limitation de débit publique (aucune donnée métier)
    await pool.query(`DELETE FROM public_rate_limits`);
  });
}
