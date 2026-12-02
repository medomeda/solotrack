// Exécuté par Vitest (setupFiles) AVANT l'import de chaque fichier de test, donc avant `@/lib/db`.
import { assertTestDatabaseUrl } from "./db-guard";

try {
  process.loadEnvFile(".env");
} catch {
  // Pas de .env (CI) : les variables viennent de l'environnement
}

// Toute connexion de `@/lib/db` pointe sur la base de test, jamais sur DATABASE_URL (développement).
process.env.DATABASE_URL = assertTestDatabaseUrl(process.env.DATABASE_URL_TEST);

// Phase 3 (ADR 008 §9, §17) : AUCUN appel réseau en test. Transport simulé, secrets factices fixes, et un `fetch` sortant
// qui lève bruyamment (tout appel accidentel à Resend ou ailleurs fait échouer le test).
process.env.EMAIL_TRANSPORT = "simulated";
delete process.env.RESEND_API_KEY;
delete process.env.EMAIL_ALLOWLIST;
process.env.EMAIL_FROM_ADDRESS = "envoi@mail.test.invalid";
process.env.UNSUBSCRIBE_SECRET = "test-unsubscribe-secret-0123456789abcdef";
process.env.CRON_SECRET = "test-cron-secret-0123456789abcdef";
process.env.RESEND_WEBHOOK_SECRET = `whsec_${Buffer.from("test-webhook-secret-0123456789abcdef").toString("base64")}`;
process.env.PUBLIC_HASH_SECRET ??= "test-public-hash-secret-0123456789abcdef";
process.env.BETTER_AUTH_URL = "http://localhost:3090";
delete process.env.EMAIL_DAILY_LIMIT_MAX;
delete process.env.EMAIL_MONTHLY_LIMIT_MAX;

globalThis.fetch = (() => {
  throw new Error("Appel réseau interdit en test (fetch)");
}) as typeof fetch;
