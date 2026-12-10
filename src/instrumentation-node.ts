/**
 * Démarrage du serveur Node (voir `instrumentation.ts`, ADR 010 §3). Étapes bloquantes, dans l'ordre :
 * 1. contrôle des variables (`APP_STARTUP_CHECKS=1`, fixée dans l'image Docker) ;
 * 2. migrations versionnées de `./drizzle` (`DB_MIGRATE_ON_START=1`, fixée dans le Compose) ;
 * 3. administrateur initial et son workspace (image Docker, ou `BOOTSTRAP_ADMIN_EMAIL` renseignée).
 * Un échec arrête le processus : le conteneur ne devient jamais « healthy » et Coolify signale le déploiement en erreur
 * (mieux vaut cela qu'une application sur un schéma obsolète). Journaux : noms d'erreurs et de variables, jamais de valeur.
 */
export async function registerNode(): Promise<void> {
  const { log } = await import("@/lib/logger");
  const env = process.env;
  const isContainer = env.APP_STARTUP_CHECKS === "1";

  try {
    if (isContainer) {
      const { assertProductionEnv } = await import("@/server/env-check");
      assertProductionEnv(env);
      log("info", "startup.env_checked");
      // Bêta : envoi réel limité à la liste d'autorisation (amendement ADR 008 du 2026-12-10). Jamais les adresses.
      if (env.EMAIL_TRANSPORT?.trim().toLowerCase() === "allowlist") {
        log("warn", "startup.email_allowlist_mode", {
          allowlistEntries: (env.EMAIL_ALLOWLIST ?? "").split(",").filter((entry) => entry.trim()).length,
        });
      }
    }

    if (env.DB_MIGRATE_ON_START === "1") {
      if (!env.DATABASE_URL) throw new Error("DATABASE_URL absente : migrations impossibles");
      const { migrateOnStart } = await import("@/server/db-migrate-on-start");
      await migrateOnStart({ connectionString: env.DATABASE_URL });
    }

    if (isContainer || env.BOOTSTRAP_ADMIN_EMAIL) {
      const { bootstrapAdmin } = await import("@/server/services/bootstrap-admin");
      await bootstrapAdmin({ env });
    }
  } catch (e) {
    // Les messages de ces étapes ne contiennent que des noms de variables ou des erreurs de schéma, jamais de valeur.
    log("error", "startup.failed", {
      errorName: e instanceof Error ? e.name : "unknown",
      message: e instanceof Error ? e.message.slice(0, 500) : "",
    });
    process.exit(1);
  }
}
