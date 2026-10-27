import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { createPipelineStageSchema, updatePipelineStageSchema } from "@/server/schemas/pipeline-stages";
import type { TestWorkspace } from "@/test/helpers";
import { cleanup, createTestWorkspace, insertTestContact } from "@/test/helpers";

import {
  createPipelineStage,
  deletePipelineStage,
  listPipelineStages,
  reorderPipelineStages,
  updatePipelineStage,
} from "./pipeline-stages";

let ws: TestWorkspace;

beforeEach(async () => {
  ws = await createTestWorkspace("stages");
});
afterEach(cleanup);

describe("createPipelineStage", () => {
  it("ajoute l'étape en fin de parcours avec sa couleur", async () => {
    const data = createPipelineStageSchema.parse({ name: "Rendez-vous pris", color: "#123456" });
    const result = await createPipelineStage(ws.ctx(), data);

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data).toMatchObject({ name: "Rendez-vous pris", color: "#123456", position: 5 });

    const stages = await listPipelineStages(ws.ctx());
    expect(stages.map((stage) => stage.name)).toEqual([
      "Nouveau",
      "Contacté",
      "Qualifié",
      "Client",
      "Élève actif",
      "Rendez-vous pris",
    ]);
  });

  it("refuse un nom déjà utilisé dans le workspace (NAME_TAKEN)", async () => {
    const data = createPipelineStageSchema.parse({ name: "Nouveau" });
    const result = await createPipelineStage(ws.ctx(), data);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("NAME_TAKEN");
  });
});

describe("updatePipelineStage", () => {
  it("renomme et change la couleur", async () => {
    const data = updatePipelineStageSchema.parse({ id: ws.stageIds[1], name: "Appelé", color: "#abcdef" });
    const result = await updatePipelineStage(ws.ctx(), data);
    expect(result.success).toBe(true);

    const stages = await listPipelineStages(ws.ctx());
    expect(stages[1]).toMatchObject({ id: ws.stageIds[1], name: "Appelé", color: "#abcdef" });
  });

  it("refuse une étape inexistante (NOT_FOUND)", async () => {
    const data = updatePipelineStageSchema.parse({
      id: "00000000-0000-4000-8000-000000000000",
      name: "Fantôme",
    });
    const result = await updatePipelineStage(ws.ctx(), data);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("NOT_FOUND");
  });

  it("refuse un nom déjà pris par une autre étape (NAME_TAKEN)", async () => {
    const data = updatePipelineStageSchema.parse({ id: ws.stageIds[1], name: "Nouveau" });
    const result = await updatePipelineStage(ws.ctx(), data);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("NAME_TAKEN");
  });
});

describe("reorderPipelineStages", () => {
  it("réécrit les positions dans l'ordre demandé", async () => {
    const reversed = [...ws.stageIds].reverse();
    const result = await reorderPipelineStages(ws.ctx(), reversed);
    expect(result.success).toBe(true);

    const stages = await listPipelineStages(ws.ctx());
    expect(stages.map((stage) => stage.id)).toEqual(reversed);
    expect(stages.map((stage) => stage.position)).toEqual([0, 1, 2, 3, 4]);
  });

  it("refuse une liste incomplète sans rien modifier (NOT_FOUND)", async () => {
    const before = await listPipelineStages(ws.ctx());
    const result = await reorderPipelineStages(ws.ctx(), [ws.stageIds[1], ws.stageIds[0]]);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("NOT_FOUND");

    const after = await listPipelineStages(ws.ctx());
    expect(after.map((stage) => stage.position)).toEqual(before.map((stage) => stage.position));
  });

  it("refuse un identifiant d'un autre workspace (NOT_FOUND)", async () => {
    const other = await createTestWorkspace("other");
    const result = await reorderPipelineStages(ws.ctx(), [...ws.stageIds.slice(1), other.stageIds[0]]);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("NOT_FOUND");
  });
});

describe("deletePipelineStage", () => {
  it("supprime une étape vide", async () => {
    const result = await deletePipelineStage(ws.ctx(), ws.stageIds[4]);
    expect(result.success).toBe(true);

    const stages = await listPipelineStages(ws.ctx());
    expect(stages.map((stage) => stage.id)).not.toContain(ws.stageIds[4]);
  });

  it("refuse de supprimer une étape qui porte des contacts (STAGE_NOT_EMPTY)", async () => {
    await insertTestContact(ws, { stageId: ws.stageIds[2] });
    const result = await deletePipelineStage(ws.ctx(), ws.stageIds[2]);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("STAGE_NOT_EMPTY");

    const stages = await listPipelineStages(ws.ctx());
    expect(stages.map((stage) => stage.id)).toContain(ws.stageIds[2]);
  });

  it("refuse de supprimer la dernière étape (LAST_STAGE)", async () => {
    for (const id of ws.stageIds.slice(1)) {
      const removal = await deletePipelineStage(ws.ctx(), id);
      expect(removal.success).toBe(true);
    }
    const result = await deletePipelineStage(ws.ctx(), ws.stageIds[0]);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("LAST_STAGE");
  });

  it("refuse une étape inexistante (NOT_FOUND)", async () => {
    const result = await deletePipelineStage(ws.ctx(), "00000000-0000-4000-8000-000000000000");
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("NOT_FOUND");
  });
});

describe("listPipelineStages", () => {
  it("renvoie les étapes dans l'ordre avec le nombre de contacts", async () => {
    await insertTestContact(ws, { stageId: ws.stageIds[0] });
    await insertTestContact(ws, { stageId: ws.stageIds[0] });
    await insertTestContact(ws, { stageId: ws.stageIds[3] });

    const stages = await listPipelineStages(ws.ctx());
    expect(stages.map((stage) => stage.contactCount)).toEqual([2, 0, 0, 1, 0]);
  });
});
