import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { member, organization } from "@/db/schema";
import { db } from "@/lib/db";
import { cleanup, createTestOrganization, createTestUser, uniqueSuffix } from "@/test/helpers";

const getSession = vi.fn();

vi.mock("next/headers", () => ({ headers: async () => new Headers() }));
vi.mock("@/lib/auth", () => ({ auth: { api: { getSession: (...args: unknown[]) => getSession(...args) } } }));

import { getWorkspaceContext } from "./workspace-context";

function sessionFor(user: { id: string; name: string }, activeOrganizationId: string | null = null) {
  return { user: { id: user.id, name: user.name }, session: { activeOrganizationId } };
}

async function memberOf(userId: string, organizationId: string, role: string, createdAt = new Date()) {
  await db.insert(member).values({ userId, organizationId, role, createdAt });
}

beforeEach(() => {
  getSession.mockReset();
});
afterEach(cleanup);

// `cache` de React hors rendu serveur ne mémoïse pas (build client/standard) : chaque appel relit la session
// et la base, donc les tests n'ont pas besoin d'adaptation.
describe("getWorkspaceContext", () => {
  it("renvoie null sans session", async () => {
    getSession.mockResolvedValue(null);
    expect(await getWorkspaceContext()).toBeNull();
  });

  it("provisionne un utilisateur sans membership puis renvoie un contexte admin", async () => {
    const u = await createTestUser();
    getSession.mockResolvedValue(sessionFor(u));
    const ctx = await getWorkspaceContext();
    expect(ctx).not.toBeNull();
    expect(ctx?.userId).toBe(u.id);
    expect(ctx?.role).toBe("admin");
    const members = await db.select().from(member).where(eq(member.userId, u.id));
    expect(members).toHaveLength(1);
    expect(members[0]?.organizationId).toBe(ctx?.workspaceId);
  });

  it("utilise l'organisation active quand l'utilisateur en est membre (avec son rôle)", async () => {
    const u = await createTestUser();
    const older = await createTestOrganization();
    const active = await createTestOrganization();
    await memberOf(u.id, older, "admin", new Date(Date.now() - 100_000));
    await memberOf(u.id, active, "viewer");
    getSession.mockResolvedValue(sessionFor(u, active));
    expect(await getWorkspaceContext()).toEqual({ userId: u.id, workspaceId: active, role: "viewer" });
  });

  it("ignore une organisation active dont l'utilisateur n'est PAS membre (isolation)", async () => {
    const u = await createTestUser();
    const foreign = await createTestOrganization();
    const own = await createTestOrganization();
    await memberOf(u.id, own, "editor");
    getSession.mockResolvedValue(sessionFor(u, foreign));
    const ctx = await getWorkspaceContext();
    expect(ctx).toEqual({ userId: u.id, workspaceId: own, role: "editor" });
    expect(ctx?.workspaceId).not.toBe(foreign);
  });

  it("ignore une organisation étrangère et provisionne un workspace propre sans appartenance", async () => {
    const u = await createTestUser();
    const foreign = await createTestOrganization();
    getSession.mockResolvedValue(sessionFor(u, foreign));
    const ctx = await getWorkspaceContext();
    expect(ctx?.workspaceId).not.toBe(foreign);
    expect(ctx?.role).toBe("admin");
    expect(await db.select().from(member).where(eq(member.organizationId, foreign))).toHaveLength(0);
  });

  it.each(["pas-un-uuid", "", "1234", "x' OR '1'='1"])(
    "ignore un activeOrganizationId non UUID (%j) sans erreur",
    async (bad) => {
      const u = await createTestUser();
      const own = await createTestOrganization();
      await memberOf(u.id, own, "admin");
      getSession.mockResolvedValue(sessionFor(u, bad));
      expect(await getWorkspaceContext()).toEqual({ userId: u.id, workspaceId: own, role: "admin" });
    },
  );

  it("renvoie null pour un rôle inconnu en base (fail secure)", async () => {
    const u = await createTestUser();
    const own = await createTestOrganization();
    await memberOf(u.id, own, "member");
    getSession.mockResolvedValue(sessionFor(u));
    expect(await getWorkspaceContext()).toBeNull();
  });

  it("renvoie null si la lecture de la session échoue", async () => {
    getSession.mockRejectedValue(new Error("panne simulée"));
    expect(await getWorkspaceContext()).toBeNull();
  });

  it("renvoie null si le provisionnement échoue (utilisateur de session inexistant)", async () => {
    const ghost = { id: "00000000-0000-4000-8000-000000000000", name: `Fantôme ${uniqueSuffix()}` };
    getSession.mockResolvedValue(sessionFor(ghost));
    expect(await getWorkspaceContext()).toBeNull();
    const orgs = await db
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.name, `Espace de ${ghost.name}`));
    expect(orgs).toHaveLength(0);
  });
});
