import { defineConfig, devices } from "@playwright/test";

// Import relatif (pas d'alias `@/`) : ce fichier est chargé par Playwright, hors de la configuration Vitest.
import { assertTestDatabaseUrl } from "./src/test/db-guard";

try {
  process.loadEnvFile(".env");
} catch {
  // Pas de .env (CI) : les variables viennent de l'environnement
}

const PORT = 3092;
const BASE_URL = `http://localhost:${PORT}`;

// Garde-fou : l'E2E ne peut JAMAIS viser la base de développement (lève une erreur si ce n'est pas `blm_test` ou `*_test`).
const testDatabaseUrl = assertTestDatabaseUrl(process.env.DATABASE_URL_TEST);

export default defineConfig({
  testDir: "./e2e",
  globalSetup: "./e2e/global-setup.ts",
  globalTeardown: "./e2e/global-teardown.ts",
  // Une seule base de test partagée (et une limitation de débit par IP) : exécution strictement en série.
  workers: 1,
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: 0,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL: BASE_URL,
    trace: "retain-on-failure",
    screenshot: "only-on-failure",
    locale: "fr-FR",
  },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
  webServer: {
    // `next start` sert le build de production : lancer `npm run build` AVANT `npm run test:e2e`
    // (en CI, l'étape « Build » précède l'étape E2E). Aucun build n'est déclenché ici.
    command: `npm run start -- --port ${PORT}`,
    url: `${BASE_URL}/connexion`,
    // Jamais de réutilisation : un serveur de développement (base `blm_dev`) pourrait répondre à la place.
    reuseExistingServer: false,
    timeout: 120_000,
    env: {
      DATABASE_URL: testDatabaseUrl,
      BETTER_AUTH_URL: BASE_URL,
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET ?? "",
      AUTH_SIGNUP_ENABLED: "true",
      // Jamais de réseau en E2E : les e-mails sont simulés (aperçu consultable, aucun appel à Resend)
      EMAIL_TRANSPORT: "simulated",
    },
  },
});
