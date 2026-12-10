/**
 * Migrations Drizzle appliquées au démarrage du conteneur (ADR 010 §3.2), si `DB_MIGRATE_ON_START=1`.
 *
 * - N'applique QUE les fichiers SQL versionnés de `./drizzle` (générés, relus et dotés d'un script de retour arrière via
 *   `/migrate-db`). Jamais `drizzle-kit` (absent de l'image), jamais `push`.
 * - Connexion dédiée (`max: 1`) qui prend un verrou consultatif de session avant `migrate()` : deux conteneurs qui
 *   démarrent ensemble s'enchaînent au lieu de migrer en parallèle.
 * - Toute erreur remonte : le serveur ne démarre pas (mieux vaut un déploiement en erreur qu'un schéma obsolète).
 */
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

import { log } from "@/lib/logger";

/** Clé fixe du verrou consultatif des migrations (texte haché par PostgreSQL, distincte de celle du bootstrap). */
export const MIGRATIONS_LOCK_KEY = "blm:startup:migrations";

export async function migrateOnStart({
  connectionString,
  migrationsFolder = "./drizzle",
}: {
  connectionString: string;
  migrationsFolder?: string;
}): Promise<void> {
  const pool = new Pool({ connectionString, max: 1 });
  const client = await pool.connect();
  try {
    await client.query("select pg_advisory_lock(hashtextextended($1, 0))", [MIGRATIONS_LOCK_KEY]);
    try {
      // `max: 1` sur un pool dont l'unique client est déjà pris : on passe le client lui-même à Drizzle.
      await migrate(drizzle(client), { migrationsFolder });
    } finally {
      await client.query("select pg_advisory_unlock(hashtextextended($1, 0))", [MIGRATIONS_LOCK_KEY]);
    }
    log("info", "startup.migrations_applied");
  } finally {
    client.release();
    await pool.end();
  }
}
