import { Pool } from "pg";

import { assertTestDatabaseUrl } from "../src/test/db-guard";
import { readFileSync } from "node:fs";

export const E2E_BASE_URL = "http://localhost:3092";
export const AUTH_STATE_PATH = "e2e/.auth/user.json";
export const CREDENTIALS_PATH = "e2e/.auth/credentials.json";

/** Adresses des utilisateurs de test : ce motif sert aussi au nettoyage (global-teardown). */
export const E2E_EMAIL_PATTERN = "e2e-%@example.test";

export const E2E_PASSWORD = "Mot-de-passe-E2E-2026!";

export type E2ECredentials = { readonly email: string; readonly password: string; readonly name: string };

export function uniqueE2EEmail(prefix: string): string {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
  return `e2e-${prefix}-${suffix}@example.test`;
}

/** Identifiants de l'utilisateur créé par global-setup. */
export function readCredentials(): E2ECredentials {
  return JSON.parse(readFileSync(CREDENTIALS_PATH, "utf8")) as E2ECredentials;
}

/**
 * Vide les contacts du workspace de l'utilisateur de test (Activités et liaisons d'étiquettes partent en cascade).
 * Base de test uniquement (garde-fou `assertTestDatabaseUrl`). Permet de partir d'un état vide à chaque test sans
 * nouvelle inscription (la limitation de débit de BetterAuth borne les inscriptions).
 */
export async function resetContacts(email: string): Promise<void> {
  try {
    process.loadEnvFile(".env");
  } catch {
    // Pas de .env (CI)
  }
  const pool = new Pool({ connectionString: assertTestDatabaseUrl(process.env.DATABASE_URL_TEST) });
  try {
    await pool.query(
      `DELETE FROM "contacts" WHERE workspace_id IN (
         SELECT m.organization_id FROM "member" m JOIN "user" u ON u.id = m.user_id WHERE u.email = $1
       )`,
      [email],
    );
  } finally {
    await pool.end();
  }
}
