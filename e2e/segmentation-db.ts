// Accès direct à la base de TEST (blm_test) pour préparer et vérifier les données des parcours de segmentation.
// Garde-fou `assertTestDatabaseUrl` : jamais la base de développement.
import { Pool } from "pg";

import { assertTestDatabaseUrl } from "../src/test/db-guard";

/** Étiquettes fournies par le provisionnement du workspace : à conserver entre deux tests. */
const DEFAULT_TAG_NAMES = ["Chaud", "Tiède", "Froid"] as const;
const DEFAULT_TAG_COLORS: Record<(typeof DEFAULT_TAG_NAMES)[number], string> = {
  Chaud: "#c65954",
  Tiède: "#a17a00",
  Froid: "#0093b4",
};

export type SeedContact = {
  email: string;
  firstName?: string | null;
  lastName?: string | null;
  type?: "prospect" | "client" | "student";
  /** Nom de l'Étape (« Nouveau », « Contacté »…). */
  stage?: string | null;
  /** Nom de l'Origine (« Saisie manuelle » par défaut). */
  source?: string;
  tags?: string[];
  /** Nombre de jours avant maintenant. */
  daysAgo?: number;
  /** Premier canal figé (ADR 007) ; absent = « Non attribué ». */
  channel?: string;
  campaign?: string;
  isDeclared?: boolean;
};

export async function withPool<T>(run: (pool: Pool) => Promise<T>): Promise<T> {
  try {
    process.loadEnvFile(".env");
  } catch {
    // Pas de .env (CI)
  }
  const pool = new Pool({ connectionString: assertTestDatabaseUrl(process.env.DATABASE_URL_TEST) });
  try {
    return await run(pool);
  } finally {
    await pool.end();
  }
}

const WORKSPACE_SQL = `SELECT m.organization_id AS id FROM "member" m JOIN "user" u ON u.id = m.user_id WHERE u.email = $1 LIMIT 1`;

export async function workspaceIdOf(pool: Pool, email: string): Promise<string> {
  const { rows } = await pool.query<{ id: string }>(WORKSPACE_SQL, [email]);
  const id = rows[0]?.id;
  if (!id) throw new Error("Workspace de test introuvable");
  return id;
}

export async function tagIdByName(email: string, name: string): Promise<string> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ id: string }>(`SELECT id FROM tags WHERE workspace_id = $1 AND name = $2`, [
      ws,
      name,
    ]);
    const id = rows[0]?.id;
    if (!id) throw new Error(`Étiquette « ${name} » introuvable`);
    return id;
  });
}

/** Crée une Origine si elle n'existe pas encore (type webinaire). */
export async function ensureSource(email: string, name: string): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(
      `INSERT INTO sources (workspace_id, name, type) VALUES ($1, $2, 'webinar') ON CONFLICT DO NOTHING`,
      [ws, name],
    );
  });
}

/** Insère des contacts (avec leurs étiquettes) directement en base ; renvoie les identifiants dans l'ordre. */
export async function seedContacts(email: string, contacts: SeedContact[]): Promise<string[]> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const ids: string[] = [];
    for (const contact of contacts) {
      const { rows } = await pool.query<{ id: string }>(
        `INSERT INTO contacts (workspace_id, email, first_name, last_name, type, source_id, pipeline_stage_id, created_at,
                               acquisition_channel, acquisition_campaign, is_acquisition_declared)
         VALUES (
           $1, $2, $3, $4, $5,
           (SELECT id FROM sources WHERE workspace_id = $1 AND name = $6),
           (SELECT id FROM pipeline_stages WHERE workspace_id = $1 AND name = $7),
           now() - ($8::int * interval '1 day'),
           $9, $10, $11
         ) RETURNING id`,
        [
          ws,
          contact.email,
          contact.firstName ?? null,
          contact.lastName ?? null,
          contact.type ?? "prospect",
          contact.source ?? "Saisie manuelle",
          contact.stage ?? null,
          contact.daysAgo ?? 0,
          contact.channel ?? null,
          contact.campaign ?? null,
          contact.isDeclared ?? false,
        ],
      );
      const id = rows[0]?.id;
      if (!id) throw new Error("Contact de test non créé");
      ids.push(id);
      for (const tagName of contact.tags ?? []) {
        await pool.query(
          `INSERT INTO contact_tags (workspace_id, contact_id, tag_id)
           SELECT $1, $2, id FROM tags WHERE workspace_id = $1 AND name = $3`,
          [ws, id, tagName],
        );
      }
    }
    return ids;
  });
}

/** Insère `count` contacts en une requête : prénom `<prefix><n>`, nom `Masse`, un jour de plus à chaque ligne. */
export async function seedMassContacts(
  email: string,
  count: number,
  options: { type: "prospect" | "client" | "student"; prefix: string },
): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(
      `INSERT INTO contacts (workspace_id, email, first_name, last_name, type, pipeline_stage_id, created_at)
       SELECT $1::uuid, lower($3::text || n::text || '@example.test'), $3::text || lpad(n::text, 3, '0'), 'Masse', $2::text,
              (SELECT id FROM pipeline_stages WHERE workspace_id = $1::uuid AND name = 'Nouveau'),
              now() - (n * interval '1 minute')
       FROM generate_series(1, $4::int) AS n`,
      [ws, options.type, options.prefix, count],
    );
  });
}

export async function tagContactsByType(email: string, type: string, tagName: string, limit: number): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(
      `INSERT INTO contact_tags (workspace_id, contact_id, tag_id)
       SELECT $1, c.id, t.id FROM (
         SELECT id FROM contacts WHERE workspace_id = $1 AND type = $2 ORDER BY first_name LIMIT $4
       ) c, tags t WHERE t.workspace_id = $1 AND t.name = $3`,
      [ws, type, tagName, limit],
    );
  });
}

export async function countTagLinks(email: string, tagName: string): Promise<number> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM contact_tags ct JOIN tags t ON t.id = ct.tag_id AND t.workspace_id = ct.workspace_id
       WHERE ct.workspace_id = $1 AND t.name = $2`,
      [ws, tagName],
    );
    return rows[0]?.n ?? 0;
  });
}

export async function countContacts(email: string): Promise<number> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM contacts WHERE workspace_id = $1`,
      [ws],
    );
    return rows[0]?.n ?? 0;
  });
}

export async function contactHasTag(email: string, contactEmail: string, tagName: string): Promise<boolean> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query(
      `SELECT 1 FROM contact_tags ct
         JOIN contacts c ON c.id = ct.contact_id AND c.workspace_id = ct.workspace_id
         JOIN tags t ON t.id = ct.tag_id AND t.workspace_id = ct.workspace_id
       WHERE ct.workspace_id = $1 AND c.email = $2 AND t.name = $3`,
      [ws, contactEmail, tagName],
    );
    return rows.length > 0;
  });
}

/** Activités de changement d'étape des contacts du workspace : une ligne par Activité. */
export async function stageChangeActivities(email: string): Promise<{ contactEmail: string; toStageName: string }[]> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ contact_email: string; to_stage_name: string }>(
      `SELECT c.email AS contact_email, i.metadata->>'toStageName' AS to_stage_name
       FROM interactions i JOIN contacts c ON c.id = i.contact_id AND c.workspace_id = i.workspace_id
       WHERE i.workspace_id = $1 AND i.type = 'stage_changed' ORDER BY c.email`,
      [ws],
    );
    return rows.map((row) => ({ contactEmail: row.contact_email, toStageName: row.to_stage_name }));
  });
}

export async function stageNameOf(email: string, contactEmail: string): Promise<string | null> {
  return withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    const { rows } = await pool.query<{ name: string | null }>(
      `SELECT s.name FROM contacts c LEFT JOIN pipeline_stages s ON s.id = c.pipeline_stage_id AND s.workspace_id = c.workspace_id
       WHERE c.workspace_id = $1 AND c.email = $2`,
      [ws, contactEmail],
    );
    return rows[0]?.name ?? null;
  });
}

/** Change le rôle de l'utilisateur de test dans son workspace (relu en base à chaque requête). */
export async function setRole(email: string, role: "admin" | "editor" | "viewer"): Promise<void> {
  await withPool(async (pool) => {
    await pool.query(`UPDATE "member" SET role = $2 WHERE user_id = (SELECT id FROM "user" WHERE email = $1)`, [
      email,
      role,
    ]);
  });
}

/** Rattache `count` contacts à une étiquette (par nom). */
export async function tagFirstContacts(email: string, tagName: string, count: number): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(
      `INSERT INTO contact_tags (workspace_id, contact_id, tag_id)
       SELECT $1, c.id, t.id FROM (SELECT id FROM contacts WHERE workspace_id = $1 ORDER BY email LIMIT $3) c, tags t
       WHERE t.workspace_id = $1 AND t.name = $2`,
      [ws, tagName, count],
    );
  });
}

/** Remet le catalogue dans son état de provisionnement : étiquettes par défaut seules (nom et couleur d'origine). */
export async function resetCatalog(email: string): Promise<void> {
  await withPool(async (pool) => {
    const ws = await workspaceIdOf(pool, email);
    await pool.query(`UPDATE "member" SET role = 'admin' WHERE organization_id = $1`, [ws]);
    await pool.query(`DELETE FROM segments WHERE workspace_id = $1`, [ws]);
    await pool.query(`DELETE FROM tags WHERE workspace_id = $1 AND name <> ALL($2::text[])`, [
      ws,
      [...DEFAULT_TAG_NAMES],
    ]);
    for (const name of DEFAULT_TAG_NAMES) {
      await pool.query(`UPDATE tags SET color = $3 WHERE workspace_id = $1 AND name = $2`, [
        ws,
        name,
        DEFAULT_TAG_COLORS[name],
      ]);
    }
    await pool.query(`DELETE FROM sources WHERE workspace_id = $1 AND name = 'Webinaire'`, [ws]);
  });
}
