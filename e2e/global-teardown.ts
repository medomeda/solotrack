import { Pool } from "pg";

// Import relatif : ce fichier est chargé par Playwright, sans l'alias `@/`.
import { assertTestDatabaseUrl } from "../src/test/db-guard";
import { E2E_EMAIL_PATTERN } from "./helpers";
import { rmSync } from "node:fs";

/**
 * Supprime les utilisateurs de test (adresses `e2e-…@example.test`) et leurs organisations (workspaces),
 * via la connexion de test uniquement. Les contacts et données liées partent en cascade avec l'organisation.
 */
export default async function globalTeardown() {
  try {
    process.loadEnvFile(".env");
  } catch {
    // Pas de .env (CI)
  }
  const pool = new Pool({ connectionString: assertTestDatabaseUrl(process.env.DATABASE_URL_TEST) });
  try {
    await pool.query(
      `DELETE FROM "organization" WHERE id IN (
         SELECT m.organization_id FROM "member" m JOIN "user" u ON u.id = m.user_id WHERE u.email LIKE $1
       )`,
      [E2E_EMAIL_PATTERN],
    );
    await pool.query(`DELETE FROM "user" WHERE email LIKE $1`, [E2E_EMAIL_PATTERN]);
  } finally {
    await pool.end();
    rmSync("e2e/.auth", { recursive: true, force: true });
  }
}
