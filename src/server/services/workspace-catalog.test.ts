import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { pipelineStages, sources, tags } from "@/db/schema";
import { db } from "@/lib/db";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

import { countWorkspaceContacts, listSourceOptions, listStageOptions, listTagOptions } from "./workspace-catalog";

let ws: TestWorkspace;

beforeEach(async () => {
  ws = await createTestWorkspace();
});
afterEach(cleanup);

describe("listStageOptions", () => {
  it("renvoie les 5 étapes dans l'ordre de position, avec couleur", async () => {
    const stages = await listStageOptions(ws.ctx());
    expect(stages.map((s) => s.name)).toEqual(["Nouveau", "Contacté", "Qualifié", "Client", "Élève actif"]);
    expect(stages.map((s) => s.position)).toEqual([0, 1, 2, 3, 4]);
    expect(stages.every((s) => /^#[0-9a-fA-F]{6}$/.test(s.color))).toBe(true);
  });

  it("suit la position, pas l'ordre de création", async () => {
    await db
      .update(pipelineStages)
      .set({ position: 10 })
      .where(eq(pipelineStages.id, ws.stageIds[0] ?? ""));
    const stages = await listStageOptions(ws.ctx());
    expect(stages.at(-1)?.name).toBe("Nouveau");
  });
});

describe("listTagOptions", () => {
  it("renvoie les étiquettes par ordre alphabétique", async () => {
    expect((await listTagOptions(ws.ctx())).map((t) => t.name)).toEqual(["Chaud", "Froid", "Tiède"]);
  });

  it("une étiquette ajoutée s'insère à sa place alphabétique", async () => {
    await db.insert(tags).values({ workspaceId: ws.workspaceId, name: "Ancien" });
    expect((await listTagOptions(ws.ctx())).map((t) => t.name)).toEqual(["Ancien", "Chaud", "Froid", "Tiède"]);
  });
});

describe("listSourceOptions", () => {
  it("ne renvoie que les origines du workspace courant", async () => {
    const other = await createTestWorkspace("autre");
    const own = await listSourceOptions(ws.ctx());
    expect(own.map((s) => s.id)).toContain(ws.sourceId);
    expect(own.map((s) => s.id)).not.toContain(other.sourceId);
  });

  it("trie par ordre alphabétique", async () => {
    await db.insert(sources).values({ workspaceId: ws.workspaceId, name: "AAA première", type: "manual_entry" });
    const names = (await listSourceOptions(ws.ctx())).map((s) => s.name);
    expect(names[0]).toBe("AAA première");
  });
});

describe("countWorkspaceContacts", () => {
  it("compte uniquement les contacts du workspace courant", async () => {
    const other = await createTestWorkspace("autre");
    await insertTestContact(ws, { email: "un@test.invalid" });
    await insertTestContact(ws, { email: "deux@test.invalid" });
    await insertTestContact(other, { email: "ailleurs@test.invalid" });
    expect(await countWorkspaceContacts(ws.ctx())).toBe(2);
    expect(await countWorkspaceContacts(other.ctx())).toBe(1);
  });
});
