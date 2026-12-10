/**
 * Premier administrateur et son workspace, créés au démarrage à partir des variables `BOOTSTRAP_*` (ADR 010 §4).
 *
 * - Agit SEULEMENT si la table `user` est vide, sous verrou consultatif de session (connexion dédiée) : deux démarrages
 *   simultanés ne créent jamais deux comptes, et un redémarrage ne recrée rien.
 * - Création par les primitives de BetterAuth (hachage identique à la connexion), indépendante de `AUTH_SIGNUP_ENABLED`
 *   (l'API publique d'inscription n'est pas utilisée).
 * - Puis `ensureWorkspace()` : workspace avec ses valeurs par défaut et rôle admin. Un échec entre les deux est rattrapé par
 *   `ensureWorkspace` à la première connexion (comportement existant).
 * - Journaux : identifiants seulement, JAMAIS l'e-mail ni le mot de passe (security.md §3).
 */
import { Pool, type PoolClient } from "pg";
import { z } from "zod";

import { log } from "@/lib/logger";

/** Clé fixe du verrou consultatif (distincte de celle des migrations). */
export const BOOTSTRAP_LOCK_KEY = "blm:startup:bootstrap-admin";

const DEFAULT_ADMIN_NAME = "Administrateur";
const DEFAULT_WORKSPACE_NAME = "BLM Consulting";

// Mêmes bornes que `src/lib/auth.ts` (minPasswordLength / maxPasswordLength).
const configSchema = z.object({
  BOOTSTRAP_ADMIN_EMAIL: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  BOOTSTRAP_ADMIN_PASSWORD: z.string().min(12).max(128),
  BOOTSTRAP_ADMIN_NAME: z.string().trim().max(100).optional(),
  BOOTSTRAP_WORKSPACE_NAME: z.string().trim().max(100).optional(),
});

export type BootstrapOutcome =
  | { status: "created"; userId: string; workspaceId: string }
  | { status: "skipped" }
  | { status: "no_user" };

const blankToUndefined = (value: string | undefined) =>
  value === undefined || value.trim() === "" ? undefined : value;

async function defaultHasUsers(client: PoolClient): Promise<boolean> {
  const result = await client.query<{ exists: boolean }>('select exists(select 1 from "user") as "exists"');
  return result.rows[0]?.exists === true;
}

/** Crée l'utilisateur (avec son compte « credential ») par les primitives de BetterAuth. */
async function createAdminUser(input: { email: string; password: string; name: string }): Promise<string> {
  const { auth } = await import("@/lib/auth");
  const ctx = await auth.$context;
  const hash = await ctx.password.hash(input.password);
  const created = await ctx.internalAdapter.createUser(
    { email: input.email, name: input.name, emailVerified: true },
    { method: "admin" },
  );
  if (!created) throw new Error("Création de l'administrateur initial sans résultat");
  await ctx.internalAdapter.linkAccount({
    providerId: "credential",
    accountId: created.id,
    userId: created.id,
    password: hash,
  });
  return created.id;
}

export async function bootstrapAdmin({
  env = process.env,
  connectionString = env.DATABASE_URL,
  hasUsers = defaultHasUsers,
}: {
  env?: NodeJS.ProcessEnv;
  connectionString?: string;
  /** Contrôle « au moins un utilisateur » exécuté sous verrou (injectable pour les tests sur une base partagée). */
  hasUsers?: (client: PoolClient) => Promise<boolean>;
} = {}): Promise<BootstrapOutcome> {
  if (!connectionString) throw new Error("DATABASE_URL absente : administrateur initial impossible");

  const pool = new Pool({ connectionString, max: 1 });
  const client = await pool.connect();
  try {
    await client.query("select pg_advisory_lock(hashtextextended($1, 0))", [BOOTSTRAP_LOCK_KEY]);
    try {
      if (await hasUsers(client)) {
        log("info", "startup.bootstrap_skipped");
        if (blankToUndefined(env.BOOTSTRAP_ADMIN_PASSWORD)) {
          log("warn", "startup.bootstrap_password_still_set", {
            message: "Retirer BOOTSTRAP_ADMIN_PASSWORD des variables de Coolify",
          });
        }
        return { status: "skipped" };
      }

      const email = blankToUndefined(env.BOOTSTRAP_ADMIN_EMAIL);
      const password = blankToUndefined(env.BOOTSTRAP_ADMIN_PASSWORD);
      if (!email && !password) {
        log("warn", "startup.no_user", {
          message:
            "Aucun utilisateur et inscription fermée : renseigner BOOTSTRAP_ADMIN_EMAIL et BOOTSTRAP_ADMIN_PASSWORD",
        });
        return { status: "no_user" };
      }

      const parsed = configSchema.safeParse({
        BOOTSTRAP_ADMIN_EMAIL: email ?? "",
        BOOTSTRAP_ADMIN_PASSWORD: password ?? "",
        BOOTSTRAP_ADMIN_NAME: blankToUndefined(env.BOOTSTRAP_ADMIN_NAME),
        BOOTSTRAP_WORKSPACE_NAME: blankToUndefined(env.BOOTSTRAP_WORKSPACE_NAME),
      });
      if (!parsed.success) {
        // Noms des variables seulement, jamais leurs valeurs
        const names = [...new Set(parsed.error.issues.map((issue) => String(issue.path[0])))].sort();
        throw new Error(
          `Administrateur initial : variables invalides ${names.join(", ")} (e-mail valide, mot de passe de 12 à 128 caractères)`,
        );
      }

      const config = parsed.data;
      const name = config.BOOTSTRAP_ADMIN_NAME || DEFAULT_ADMIN_NAME;
      const userId = await createAdminUser({
        email: config.BOOTSTRAP_ADMIN_EMAIL,
        password: config.BOOTSTRAP_ADMIN_PASSWORD,
        name,
      });
      const { ensureWorkspace } = await import("@/server/services/provision-workspace");
      const { workspaceId } = await ensureWorkspace(
        { id: userId, name },
        { workspaceName: config.BOOTSTRAP_WORKSPACE_NAME || DEFAULT_WORKSPACE_NAME },
      );
      log("info", "startup.bootstrap_admin_created", { userId, workspaceId });
      return { status: "created", userId, workspaceId };
    } finally {
      await client.query("select pg_advisory_unlock(hashtextextended($1, 0))", [BOOTSTRAP_LOCK_KEY]);
    }
  } finally {
    client.release();
    await pool.end();
  }
}
