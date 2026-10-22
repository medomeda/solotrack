// Exécuté par Vitest (setupFiles) AVANT l'import de chaque fichier de test, donc avant `@/lib/db`.
import { assertTestDatabaseUrl } from "./db-guard";

try {
  process.loadEnvFile(".env");
} catch {
  // Pas de .env (CI) : les variables viennent de l'environnement
}

// Toute connexion de `@/lib/db` pointe sur la base de test, jamais sur DATABASE_URL (développement).
process.env.DATABASE_URL = assertTestDatabaseUrl(process.env.DATABASE_URL_TEST);
