import { asc, eq } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";

import { member, organization, pipelineStages, sources, tags } from "@/db/schema";
import { db } from "@/lib/db";
import { cleanup, createTestUser } from "@/test/helpers";

import { ensureWorkspace } from "./provision-workspace";

afterEach(cleanup);

async function stageIdsOf(workspaceId: string): Promise<string[]> {
  const rows = await db
    .select({ id: pipelineStages.id })
    .from(pipelineStages)
    .where(eq(pipelineStages.workspaceId, workspaceId));
  return rows.map((r) => r.id);
}

describe("ensureWorkspace", () => {
  it("crée 1 organisation, 1 membre admin, 5 étapes, 3 étiquettes et 1 origine manual_entry", async () => {
    const u = await createTestUser();
    const { workspaceId } = await ensureWorkspace(u);

    const orgs = await db.select().from(organization).where(eq(organization.id, workspaceId));
    expect(orgs).toHaveLength(1);

    const members = await db.select().from(member).where(eq(member.organizationId, workspaceId));
    expect(members).toHaveLength(1);
    expect(members[0]?.userId).toBe(u.id);
    expect(members[0]?.role).toBe("admin");

    const stages = await db
      .select({ name: pipelineStages.name, position: pipelineStages.position })
      .from(pipelineStages)
      .where(eq(pipelineStages.workspaceId, workspaceId))
      .orderBy(asc(pipelineStages.position));
    expect(stages).toEqual([
      { name: "Nouveau", position: 0 },
      { name: "Contacté", position: 1 },
      { name: "Qualifié", position: 2 },
      { name: "Client", position: 3 },
      { name: "Élève actif", position: 4 },
    ]);

    const tagRows = await db.select({ name: tags.name }).from(tags).where(eq(tags.workspaceId, workspaceId));
    expect(tagRows.map((t) => t.name).sort()).toEqual(["Chaud", "Froid", "Tiède"]);

    const sourceRows = await db
      .select({ type: sources.type })
      .from(sources)
      .where(eq(sources.workspaceId, workspaceId));
    expect(sourceRows).toEqual([{ type: "manual_entry" }]);
  });

  it("est idempotent : second appel = même workspace, rien de plus créé", async () => {
    const u = await createTestUser();
    const first = await ensureWorkspace(u);
    const second = await ensureWorkspace(u);
    expect(second.workspaceId).toBe(first.workspaceId);

    expect(await db.select().from(member).where(eq(member.userId, u.id))).toHaveLength(1);
    expect(await stageIdsOf(first.workspaceId)).toHaveLength(5);
    expect(await db.select().from(tags).where(eq(tags.workspaceId, first.workspaceId))).toHaveLength(3);
    expect(await db.select().from(sources).where(eq(sources.workspaceId, first.workspaceId))).toHaveLength(1);
  });

  it("concurrence : 5 appels simultanés pour le même utilisateur ne créent qu'un workspace", async () => {
    const u = await createTestUser();
    const results = await Promise.all(Array.from({ length: 5 }, () => ensureWorkspace(u)));
    const ids = new Set(results.map((r) => r.workspaceId));
    expect(ids.size).toBe(1);

    expect(await db.select().from(member).where(eq(member.userId, u.id))).toHaveLength(1);
    const [workspaceId] = [...ids];
    expect(await stageIdsOf(workspaceId ?? "")).toHaveLength(5);
  });

  it("deux utilisateurs distincts obtiennent deux workspaces distincts, sans donnée partagée", async () => {
    const u1 = await createTestUser("a");
    const u2 = await createTestUser("b");
    const [r1, r2] = await Promise.all([ensureWorkspace(u1), ensureWorkspace(u2)]);
    expect(r1.workspaceId).not.toBe(r2.workspaceId);

    const stages1 = await stageIdsOf(r1.workspaceId);
    const stages2 = await stageIdsOf(r2.workspaceId);
    expect(stages1).toHaveLength(5);
    expect(stages2).toHaveLength(5);
    expect(stages1.filter((id) => stages2.includes(id))).toEqual([]);
  });

  it("gère un nom vide : nom d'espace et slug de repli", async () => {
    const u = await createTestUser();
    const { workspaceId } = await ensureWorkspace({ id: u.id, name: "   " });
    const [org] = await db.select().from(organization).where(eq(organization.id, workspaceId));
    expect(org?.name).toBe("Espace de Mon espace");
    expect(org?.slug).toMatch(/^mon-espace-[0-9a-f]{8}$/);
  });

  it("option workspaceName (ADR 010 §4) : nom et slug du workspace, valeurs par défaut identiques", async () => {
    const u = await createTestUser();
    const { workspaceId } = await ensureWorkspace(u, { workspaceName: "  BLM Consulting  " });
    const [org] = await db.select().from(organization).where(eq(organization.id, workspaceId));
    expect(org?.name).toBe("BLM Consulting");
    expect(org?.slug).toMatch(/^blm-consulting-[0-9a-f]{8}$/);
    expect(await stageIdsOf(workspaceId)).toHaveLength(5);

    // Sans effet sur un workspace existant
    const again = await ensureWorkspace(u, { workspaceName: "Autre nom" });
    expect(again.workspaceId).toBe(workspaceId);
    const [same] = await db
      .select({ name: organization.name })
      .from(organization)
      .where(eq(organization.id, workspaceId));
    expect(same?.name).toBe("BLM Consulting");
  });

  it("option workspaceName vide : nom par défaut « Espace de … »", async () => {
    const u = await createTestUser();
    const { workspaceId } = await ensureWorkspace(u, { workspaceName: "   " });
    const [org] = await db.select().from(organization).where(eq(organization.id, workspaceId));
    expect(org?.name).toBe(`Espace de ${u.name}`);
  });

  it("atomicité : un utilisateur inexistant (FK member) ne laisse aucune organisation orpheline", async () => {
    const marker = `Fantôme-${Date.now()}`;
    await expect(ensureWorkspace({ id: "00000000-0000-4000-8000-000000000000", name: marker })).rejects.toThrow();
    const orphans = await db
      .select({ id: organization.id })
      .from(organization)
      .where(eq(organization.name, `Espace de ${marker}`));
    expect(orphans).toHaveLength(0);
  });
});
