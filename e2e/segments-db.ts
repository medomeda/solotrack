// Accès direct à la base de TEST pour les parcours « Segments » (mêmes garde-fous que segmentation-db.ts).
import { withPool, workspaceIdOf } from "./segmentation-db";

/** Activités d'étiquette (tag_added / tag_removed) du workspace : contact, type et nom de l'étiquette copié. */
export async function tagActivities(email: string): Promise<{ contactEmail: string; type: string; tagName: string }[]> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ contact_email: string; type: string; tag_name: string }>(
      `SELECT c.email AS contact_email, i.type, i.metadata->>'tagName' AS tag_name
       FROM interactions i JOIN contacts c ON c.id = i.contact_id AND c.workspace_id = i.workspace_id
       WHERE i.workspace_id = $1 AND i.type IN ('tag_added', 'tag_removed') ORDER BY c.email, i.type`,
      [ws],
    );
    return rows.map((row) => ({ contactEmail: row.contact_email, type: row.type, tagName: row.tag_name }));
  });
}

/** Supprime une étiquette du catalogue (les liaisons partent en cascade). */
export async function removeTagByName(email: string, name: string): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(`DELETE FROM tags WHERE workspace_id = $1 AND name = $2`, [ws, name]);
  });
}

export async function countSegments(email: string): Promise<number> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM segments WHERE workspace_id = $1`,
      [ws],
    );
    return rows[0]?.n ?? 0;
  });
}

/** Insère un Segment directement en base (filtres au format JSON stocké). */
export async function insertSegment(email: string, name: string, filters: Record<string, unknown>): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(`INSERT INTO segments (workspace_id, name, filters) VALUES ($1, $2, $3::jsonb)`, [
      ws,
      name,
      JSON.stringify(filters),
    ]);
  });
}

/** Crée une étiquette personnalisée (le catalogue par défaut est restauré par `resetCatalog`). */
export async function createTagByName(email: string, name: string): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(`INSERT INTO tags (workspace_id, name, color) VALUES ($1, $2, '#445566')`, [ws, name]);
  });
}
