// À importer AVANT tout module qui charge `@/lib/db` : son pool lit `DATABASE_URL` au chargement.
// Remplace `DATABASE_URL` par la base de TEST (garde-fou `assertTestDatabaseUrl` : jamais la base de développement).
import { assertTestDatabaseUrl } from "../src/test/db-guard";

try {
  process.loadEnvFile(".env");
} catch {
  // Pas de .env (CI)
}
process.env.DATABASE_URL = assertTestDatabaseUrl(process.env.DATABASE_URL_TEST);
