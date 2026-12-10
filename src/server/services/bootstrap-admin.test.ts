// Administrateur initial (ADR 010 §4). La base de test est partagée : « table vide » est simulée par un contrôle limité
// aux adresses d'un domaine propre à chaque test (option `hasUsers`) ; le contrôle réel est testé à part (utilisateurs existants).
import { and, eq, like } from "drizzle-orm";
import type { PoolClient } from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { account, member, organization, pipelineStages, user } from "@/db/schema";
import { db } from "@/lib/db";
import { bootstrapAdmin } from "@/server/services/bootstrap-admin";
import { cleanup, createTestUser, trackUser, uniqueSuffix } from "@/test/helpers";

// Le plugin nextCookies() lit les cookies de la requête Next.js : hors serveur, on lui en fournit des factices.
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ set: vi.fn(), get: vi.fn(), delete: vi.fn() }),
}));

const PASSWORD = "mot-de-passe-initial-solide";

let domain = "";
let output: string[] = [];

beforeEach(() => {
  domain = `bootstrap-${uniqueSuffix()}.test.invalid`;
  output = [];
  vi.spyOn(process.stdout, "write").mockImplementation((chunk: string | Uint8Array) => {
    output.push(String(chunk));
    return true;
  });
});

afterEach(async () => {
  vi.restoreAllMocks();
  const rows = await db
    .select({ id: user.id })
    .from(user)
    .where(like(user.email, `%@${domain}`));
  for (const row of rows) trackUser(row.id);
  await cleanup();
});

/** « Table vide » vue par le test : aucun utilisateur du domaine du test. */
const scopedHasUsers = (client: PoolClient) =>
  client
    .query<{ exists: boolean }>('select exists(select 1 from "user" where email like $1) as "exists"', [`%@${domain}`])
    .then((r) => r.rows[0]?.exists === true);

function env(overrides: Record<string, string | undefined> = {}): NodeJS.ProcessEnv {
  return {
    NODE_ENV: "test",
    DATABASE_URL: process.env.DATABASE_URL,
    BOOTSTRAP_ADMIN_EMAIL: `  Medo@${domain.toUpperCase()} `,
    BOOTSTRAP_ADMIN_PASSWORD: PASSWORD,
    BOOTSTRAP_ADMIN_NAME: "Medo",
    BOOTSTRAP_WORKSPACE_NAME: "BLM Consulting",
    ...overrides,
  };
}

async function usersOfDomain() {
  return db
    .select({ id: user.id, email: user.email, name: user.name, emailVerified: user.emailVerified })
    .from(user)
    .where(like(user.email, `%@${domain}`));
}

describe("bootstrapAdmin", () => {
  it("table vide : crée l'utilisateur, son compte « credential » et un workspace dont il est admin", async () => {
    const outcome = await bootstrapAdmin({ env: env(), hasUsers: scopedHasUsers });
    expect(outcome.status).toBe("created");
    if (outcome.status !== "created") return;

    const users = await usersOfDomain();
    expect(users).toEqual([{ id: outcome.userId, email: `medo@${domain}`, name: "Medo", emailVerified: true }]);

    const accounts = await db
      .select({ providerId: account.providerId, accountId: account.accountId, password: account.password })
      .from(account)
      .where(eq(account.userId, outcome.userId));
    expect(accounts).toHaveLength(1);
    expect(accounts[0]?.providerId).toBe("credential");
    expect(accounts[0]?.accountId).toBe(outcome.userId);
    expect(accounts[0]?.password).toBeTruthy();
    expect(accounts[0]?.password).not.toContain(PASSWORD);

    const [org] = await db
      .select({ name: organization.name })
      .from(organization)
      .where(eq(organization.id, outcome.workspaceId));
    expect(org?.name).toBe("BLM Consulting");
    const members = await db
      .select({ role: member.role })
      .from(member)
      .where(and(eq(member.organizationId, outcome.workspaceId), eq(member.userId, outcome.userId)));
    expect(members).toEqual([{ role: "admin" }]);
    const stages = await db.select().from(pipelineStages).where(eq(pipelineStages.workspaceId, outcome.workspaceId));
    expect(stages).toHaveLength(5);
  });

  it("le mot de passe créé permet de se connecter (hachage BetterAuth), inscription fermée ou non", async () => {
    const previous = process.env.AUTH_SIGNUP_ENABLED;
    delete process.env.AUTH_SIGNUP_ENABLED;
    try {
      const outcome = await bootstrapAdmin({ env: env(), hasUsers: scopedHasUsers });
      expect(outcome.status).toBe("created");
      const { auth } = await import("@/lib/auth");
      const session = await auth.api.signInEmail({ body: { email: `medo@${domain}`, password: PASSWORD } });
      expect(session.user.email).toBe(`medo@${domain}`);
    } finally {
      if (previous === undefined) delete process.env.AUTH_SIGNUP_ENABLED;
      else process.env.AUTH_SIGNUP_ENABLED = previous;
    }
  });

  it("idempotent : un second démarrage ne crée rien et avertit si le mot de passe est encore présent", async () => {
    expect((await bootstrapAdmin({ env: env(), hasUsers: scopedHasUsers })).status).toBe("created");
    expect((await bootstrapAdmin({ env: env(), hasUsers: scopedHasUsers })).status).toBe("skipped");
    expect(await usersOfDomain()).toHaveLength(1);
    expect(output.join("")).toContain("startup.bootstrap_password_still_set");
  });

  it("concurrence : deux démarrages simultanés ne créent qu'un seul compte (verrou consultatif)", async () => {
    const results = await Promise.all([
      bootstrapAdmin({ env: env(), hasUsers: scopedHasUsers }),
      bootstrapAdmin({ env: env(), hasUsers: scopedHasUsers }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(["created", "skipped"]);
    expect(await usersOfDomain()).toHaveLength(1);
  });

  it("utilisateurs déjà présents (contrôle réel de la table) : rien n'est créé", async () => {
    await createTestUser("deja-la");
    const outcome = await bootstrapAdmin({ env: env() });
    expect(outcome).toEqual({ status: "skipped" });
    expect(await usersOfDomain()).toHaveLength(0);
  });

  it("mot de passe de 11 caractères : erreur explicite (noms des variables seulement), aucun compte", async () => {
    const shortPassword = "court-11car";
    await expect(
      bootstrapAdmin({ env: env({ BOOTSTRAP_ADMIN_PASSWORD: shortPassword }), hasUsers: scopedHasUsers }),
    ).rejects.toThrow(/BOOTSTRAP_ADMIN_PASSWORD/);
    await bootstrapAdmin({ env: env({ BOOTSTRAP_ADMIN_PASSWORD: shortPassword }), hasUsers: scopedHasUsers }).catch(
      (e: unknown) => {
        expect(String(e)).not.toContain(shortPassword);
        expect(String(e)).not.toContain(domain);
      },
    );
    expect(await usersOfDomain()).toHaveLength(0);
  });

  it("e-mail invalide ou mot de passe seul : erreur, aucun compte", async () => {
    await expect(
      bootstrapAdmin({ env: env({ BOOTSTRAP_ADMIN_EMAIL: "pas-un-email" }), hasUsers: scopedHasUsers }),
    ).rejects.toThrow(/BOOTSTRAP_ADMIN_EMAIL/);
    await expect(
      bootstrapAdmin({ env: env({ BOOTSTRAP_ADMIN_EMAIL: undefined }), hasUsers: scopedHasUsers }),
    ).rejects.toThrow(/BOOTSTRAP_ADMIN_EMAIL/);
    expect(await usersOfDomain()).toHaveLength(0);
  });

  it("variables absentes et table vide : avertissement startup.no_user, rien n'est créé", async () => {
    const outcome = await bootstrapAdmin({
      env: env({ BOOTSTRAP_ADMIN_EMAIL: undefined, BOOTSTRAP_ADMIN_PASSWORD: "" }),
      hasUsers: scopedHasUsers,
    });
    expect(outcome).toEqual({ status: "no_user" });
    expect(output.join("")).toContain("startup.no_user");
  });

  it("valeurs par défaut : nom « Administrateur » et workspace « BLM Consulting »", async () => {
    const outcome = await bootstrapAdmin({
      env: env({ BOOTSTRAP_ADMIN_NAME: undefined, BOOTSTRAP_WORKSPACE_NAME: "" }),
      hasUsers: scopedHasUsers,
    });
    if (outcome.status !== "created") throw new Error("compte attendu");
    const [u] = await usersOfDomain();
    expect(u?.name).toBe("Administrateur");
    const [org] = await db
      .select({ name: organization.name })
      .from(organization)
      .where(eq(organization.id, outcome.workspaceId));
    expect(org?.name).toBe("BLM Consulting");
  });

  it("journaux : identifiants seulement, jamais l'e-mail ni le mot de passe", async () => {
    const outcome = await bootstrapAdmin({ env: env(), hasUsers: scopedHasUsers });
    await bootstrapAdmin({ env: env(), hasUsers: scopedHasUsers });
    if (outcome.status !== "created") throw new Error("compte attendu");
    const logs = output.join("");
    expect(logs).toContain("startup.bootstrap_admin_created");
    expect(logs).toContain(outcome.userId);
    expect(logs.toLowerCase()).not.toContain(domain);
    expect(logs).not.toContain("medo@");
    expect(logs).not.toContain(PASSWORD);
  });
});
