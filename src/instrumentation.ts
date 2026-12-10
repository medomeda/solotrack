import type { Instrumentation } from "next";

/**
 * Démarrage du serveur (ADR 010 §3). Le code propre à Node (contrôle des variables, migrations, administrateur initial)
 * vit dans `instrumentation-node.ts`, importé dynamiquement : il n'est jamais analysé pour l'Edge Runtime.
 * En développement et en E2E, rien ne s'exécute tant que les variables `APP_STARTUP_CHECKS`, `DB_MIGRATE_ON_START` et
 * `BOOTSTRAP_ADMIN_EMAIL` sont absentes (elles sont fixées par l'image Docker et le Compose).
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await (await import("./instrumentation-node")).registerNode();
  }
}

/**
 * Toute erreur serveur non gérée (page, Server Action, route d'API) : journalisée avec son `digest` (code affiché à
 * l'utilisateur), la méthode et le chemin SANS paramètres de requête. Jamais d'e-mail, de jeton, de corps ni de message
 * d'erreur (il peut contenir une donnée saisie) : seulement le nom de l'erreur.
 */
export const onRequestError: Instrumentation.onRequestError = async (err, request, context) => {
  const fields = {
    errorName: err instanceof Error ? err.name : "unknown",
    digest: (err as { digest?: unknown }).digest?.toString() ?? "",
    method: request.method,
    path: request.path.split("?")[0] ?? "",
    routePath: context.routePath,
    routeType: context.routeType,
  };
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { log } = await import("@/lib/logger");
    log("error", "request.failed", fields);
  } else {
    console.error(
      JSON.stringify({ level: "error", event: "request.failed", time: new Date().toISOString(), ...fields }),
    );
  }
};
