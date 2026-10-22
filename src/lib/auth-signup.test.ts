import { eq } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";

import { user } from "@/db/schema";
import { db } from "@/lib/db";
import { cleanup, trackUser, uniqueSuffix } from "@/test/helpers";

// Le plugin nextCookies() lit les cookies de la requête Next.js : hors serveur, on lui en fournit des factices.
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ set: vi.fn(), get: vi.fn(), delete: vi.fn() }),
}));

const VALID_PASSWORD = "un-mot-de-passe-solide-1";

/** Recharge `@/lib/auth` avec une valeur donnée de AUTH_SIGNUP_ENABLED (lue à l'initialisation du module). */
async function loadAuth(signupEnabled: string | undefined) {
  vi.resetModules();
  if (signupEnabled === undefined) delete process.env.AUTH_SIGNUP_ENABLED;
  else process.env.AUTH_SIGNUP_ENABLED = signupEnabled;
  return (await import("@/lib/auth")).auth;
}

function newCredentials() {
  const suffix = uniqueSuffix();
  return { name: `Inscrit ${suffix}`, email: `signup-${suffix}@test.invalid` };
}

async function userExists(email: string): Promise<boolean> {
  const rows = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).limit(1);
  return rows.length > 0;
}

const originalFlag = process.env.AUTH_SIGNUP_ENABLED;

afterEach(async () => {
  if (originalFlag === undefined) delete process.env.AUTH_SIGNUP_ENABLED;
  else process.env.AUTH_SIGNUP_ENABLED = originalFlag;
  await cleanup();
});

describe("inscription pilotée par AUTH_SIGNUP_ENABLED", () => {
  it.each([undefined, "false", "TRUE", "1", ""])("refuse l'inscription quand la variable vaut %j", async (flag) => {
    const auth = await loadAuth(flag);
    const { name, email } = newCredentials();

    const error = await auth.api
      .signUpEmail({ body: { name, email, password: VALID_PASSWORD } })
      .then(() => null)
      .catch((e: unknown) => e);

    expect(error).not.toBeNull();
    // Refus côté client (4xx), jamais une erreur serveur
    const statusCode = (error as { statusCode?: number }).statusCode ?? 0;
    expect(statusCode).toBeGreaterThanOrEqual(400);
    expect(statusCode).toBeLessThan(500);
    // Aucun compte n'a été créé
    expect(await userExists(email)).toBe(false);
  });

  it("accepte l'inscription quand la variable vaut exactement « true »", async () => {
    const auth = await loadAuth("true");
    const { name, email } = newCredentials();

    const result = await auth.api.signUpEmail({ body: { name, email, password: VALID_PASSWORD } });

    expect(result.user.id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    trackUser(result.user.id);
    expect(await userExists(email)).toBe(true);
  });

  it("refuse un mot de passe de moins de 12 caractères même quand l'inscription est ouverte", async () => {
    const auth = await loadAuth("true");
    const { name, email } = newCredentials();

    const error = await auth.api
      .signUpEmail({ body: { name, email, password: "court-1234" } })
      .then(() => null)
      .catch((e: unknown) => e);

    expect(error).not.toBeNull();
    expect(await userExists(email)).toBe(false);
  });
});
