import { type FullConfig, request } from "@playwright/test";
import { Pool } from "pg";

import { assertTestDatabaseUrl } from "../src/test/db-guard";
import { AUTH_STATE_PATH, CREDENTIALS_PATH, E2E_BASE_URL, E2E_PASSWORD, uniqueE2EEmail } from "./helpers";
import { mkdirSync, writeFileSync } from "node:fs";

/**
 * Les compteurs de limitation de débit de BetterAuth sont stockés en base (persistants d'une exécution à l'autre) :
 * deux exécutions rapprochées dépasseraient 5 inscriptions par minute (HTTP 429). On les vide, sur la base de test
 * uniquement (garde-fou `assertTestDatabaseUrl`).
 */
async function resetRateLimits() {
  try {
    process.loadEnvFile(".env");
  } catch {
    // Pas de .env (CI)
  }
  const pool = new Pool({ connectionString: assertTestDatabaseUrl(process.env.DATABASE_URL_TEST) });
  try {
    await pool.query('DELETE FROM "rate_limit"');
  } finally {
    await pool.end();
  }
}

/**
 * Crée l'utilisateur de test partagé par les specs : une seule inscription (BetterAuth limite à 5 par minute et par IP),
 * puis une visite de /contacts qui déclenche la création de son workspace, puis sauvegarde de l'état d'authentification.
 */
export default async function globalSetup(_config: FullConfig) {
  await resetRateLimits();
  const credentials = { email: uniqueE2EEmail("setup"), password: E2E_PASSWORD, name: "Utilisateur E2E" };

  const api = await request.newContext({ baseURL: E2E_BASE_URL, extraHTTPHeaders: { origin: E2E_BASE_URL } });
  try {
    const signUp = await api.post("/api/auth/sign-up/email", { data: credentials });
    if (!signUp.ok()) {
      throw new Error(`Inscription de l'utilisateur E2E refusée (HTTP ${signUp.status()}).`);
    }

    // Premier accès au dashboard : crée le workspace de l'utilisateur.
    const page = await api.get("/contacts", { maxRedirects: 0 });
    if (page.status() !== 200) {
      throw new Error(`/contacts n'a pas répondu 200 après l'inscription (HTTP ${page.status()}).`);
    }

    mkdirSync("e2e/.auth", { recursive: true });
    writeFileSync(CREDENTIALS_PATH, JSON.stringify(credentials), "utf8");
    await api.storageState({ path: AUTH_STATE_PATH });
  } finally {
    await api.dispose();
  }
}
