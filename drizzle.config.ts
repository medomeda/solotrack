import { defineConfig } from "drizzle-kit";

// drizzle-kit ne lit pas .env : on le charge ici si le fichier existe (en CI, les variables viennent de l'environnement).
try {
  process.loadEnvFile(".env");
} catch {
  // Pas de fichier .env : on s'appuie sur les variables déjà présentes.
}

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) {
  throw new Error("DATABASE_URL est absente : renseignez-la dans .env avant d'utiliser drizzle-kit.");
}

export default defineConfig({
  dialect: "postgresql",
  schema: "./src/db/schema",
  out: "./drizzle",
  dbCredentials: { url: databaseUrl },
});
