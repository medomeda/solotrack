// Isolation inter-workspace des services « étapes » et du Parcours commercial.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { pipelineStages } from "@/db/schema";
import { db } from "@/lib/db";
import { createPipelineStageSchema } from "@/server/schemas/pipeline-stages";
import type { TestWorkspace } from "@/test/helpers";
import { cleanup, createTestWorkspace, insertTestContact, uniqueSuffix } from "@/test/helpers";

import { listKanban } from "./contacts";
import {
  createPipelineStage,
  deletePipelineStage,
  listPipelineStages,
  reorderPipelineStages,
  updatePipelineStage,
} from "./pipeline-stages";

let a: TestWorkspace;
let b: TestWorkspace;

beforeEach(async () => {
  a = await createTestWorkspace("a");
  b = await createTestWorkspace("b");
});
afterEach(cleanup);

describe("isolation des étapes", () => {
  it("liste uniquement les étapes du workspace courant", async () => {
    const listA = await listPipelineStages(a.ctx());
    const listB = await listPipelineStages(b.ctx());

    expect(listA.map((stage) => stage.id)).toEqual(a.stageIds);
    expect(listB.map((stage) => stage.id)).toEqual(b.stageIds);
    expect(listA.some((stage) => b.stageIds.includes(stage.id))).toBe(false);
  });

  it("une création dans A n'apparaît pas dans B", async () => {
    const data = createPipelineStageSchema.parse({ name: `Étape ${uniqueSuffix()}` });
    const created = await createPipelineStage(a.ctx(), data);
    expect(created.success).toBe(true);

    const listB = await listPipelineStages(b.ctx());
    if (created.success) {
      expect(listB.some((stage) => stage.id === created.data.id)).toBe(false);
    }
  });

  it("refuse de renommer une étape de B depuis A (NOT_FOUND) et ne la modifie pas", async () => {
    const result = await updatePipelineStage(a.ctx(), { id: b.stageIds[0], name: "Piratée" });
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("NOT_FOUND");

    const [row] = await db.select().from(pipelineStages).where(eq(pipelineStages.id, b.stageIds[0]));
    expect(row?.name).toBe("Nouveau");
  });

  it("refuse de supprimer une étape de B depuis A (NOT_FOUND)", async () => {
    const result = await deletePipelineStage(a.ctx(), b.stageIds[4]);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("NOT_FOUND");

    const [row] = await db
      .select({ id: pipelineStages.id })
      .from(pipelineStages)
      .where(eq(pipelineStages.id, b.stageIds[4]));
    expect(row?.id).toBe(b.stageIds[4]);
  });

  it("refuse un réordonnancement mêlant des étapes de B (NOT_FOUND)", async () => {
    const result = await reorderPipelineStages(a.ctx(), [...a.stageIds.slice(0, 4), b.stageIds[0]]);
    expect(result.success).toBe(false);
    if (!result.success) expect(result.code).toBe("NOT_FOUND");

    const listA = await listPipelineStages(a.ctx());
    expect(listA.map((stage) => stage.position)).toEqual([0, 1, 2, 3, 4]);
  });
});

describe("isolation du Parcours commercial", () => {
  it("ne montre que les contacts du workspace courant", async () => {
    await insertTestContact(a, { stageId: a.stageIds[0], email: `a-${uniqueSuffix()}@test.invalid` });
    await insertTestContact(b, { stageId: b.stageIds[0], email: `b-${uniqueSuffix()}@test.invalid` });

    const columnsA = await listKanban(a.ctx());
    const columnsB = await listKanban(b.ctx());

    expect(columnsA.reduce((sum, column) => sum + column.total, 0)).toBe(1);
    expect(columnsB.reduce((sum, column) => sum + column.total, 0)).toBe(1);
    expect(columnsA.every((column) => column.total <= 1)).toBe(true);

    const idsA = columnsA.flatMap((column) => column.contacts.map((contact) => contact.id));
    const idsB = columnsB.flatMap((column) => column.contacts.map((contact) => contact.id));
    expect(idsA.some((id) => idsB.includes(id))).toBe(false);
  });
});
