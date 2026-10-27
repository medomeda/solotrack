import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, contactTags, pipelineStages } from "@/db/schema";
import { db } from "@/lib/db";
import { KANBAN_COLUMN_LIMIT } from "@/server/schemas/pipeline-stages";
import type { TestWorkspace } from "@/test/helpers";
import { cleanup, createTestWorkspace, insertTestContact, uniqueSuffix } from "@/test/helpers";

import { listKanban } from "./contacts";

let ws: TestWorkspace;

beforeEach(async () => {
  ws = await createTestWorkspace("kanban");
});
afterEach(cleanup);

describe("listKanban", () => {
  it("renvoie une colonne par étape, dans l'ordre configuré, avec les totaux", async () => {
    await insertTestContact(ws, { stageId: ws.stageIds[0], email: `k1-${uniqueSuffix()}@test.invalid` });
    await insertTestContact(ws, { stageId: ws.stageIds[0], email: `k2-${uniqueSuffix()}@test.invalid` });
    await insertTestContact(ws, { stageId: ws.stageIds[2], email: `k3-${uniqueSuffix()}@test.invalid` });

    const columns = await listKanban(ws.ctx());
    expect(columns.map((column) => column.stage.name)).toEqual([
      "Nouveau",
      "Contacté",
      "Qualifié",
      "Client",
      "Élève actif",
    ]);
    expect(columns.map((column) => column.total)).toEqual([2, 0, 1, 0, 0]);
    expect(columns[1]?.contacts).toEqual([]);
  });

  it("trie les cartes de la plus récente à la plus ancienne", async () => {
    const older = await insertTestContact(ws, {
      stageId: ws.stageIds[0],
      createdAt: new Date("2026-01-01T10:00:00Z"),
    });
    const newer = await insertTestContact(ws, {
      stageId: ws.stageIds[0],
      createdAt: new Date("2026-01-02T10:00:00Z"),
    });

    const [column] = await listKanban(ws.ctx());
    expect(column?.contacts.map((contact) => contact.id)).toEqual([newer.id, older.id]);
  });

  it("joint les étiquettes de chaque carte en une requête", async () => {
    const first = await insertTestContact(ws, { stageId: ws.stageIds[0] });
    await insertTestContact(ws, { stageId: ws.stageIds[0] });
    await db.insert(contactTags).values([
      { workspaceId: ws.workspaceId, contactId: first.id, tagId: ws.tagIds[0] },
      { workspaceId: ws.workspaceId, contactId: first.id, tagId: ws.tagIds[1] },
    ]);

    const [column] = await listKanban(ws.ctx());
    const card = column?.contacts.find((contact) => contact.id === first.id);
    expect(card?.tags.map((tag) => tag.name)).toEqual(["Chaud", "Froid"]);
  });

  it(`limite chaque colonne à ${KANBAN_COLUMN_LIMIT} cartes tout en gardant le total réel`, async () => {
    const suffix = uniqueSuffix();
    const total = KANBAN_COLUMN_LIMIT + 5;
    await db.insert(contacts).values(
      Array.from({ length: total }, (_, index) => ({
        workspaceId: ws.workspaceId,
        email: `bulk-${suffix}-${index}@test.invalid`,
        pipelineStageId: ws.stageIds[0],
        createdAt: new Date(Date.UTC(2026, 0, 1, 0, 0, index)),
      })),
    );

    const [column] = await listKanban(ws.ctx());
    expect(column?.total).toBe(total);
    expect(column?.contacts).toHaveLength(KANBAN_COLUMN_LIMIT);
    // Les 5 plus anciens ne sont pas rendus ; le plus récent est en tête
    expect(column?.contacts[0]?.email).toBe(`bulk-${suffix}-${total - 1}@test.invalid`);
    expect(column?.contacts.some((contact) => contact.email === `bulk-${suffix}-0@test.invalid`)).toBe(false);
  });

  it("ne renvoie aucune colonne quand le workspace n'a plus d'étape", async () => {
    await db.delete(pipelineStages).where(eq(pipelineStages.workspaceId, ws.workspaceId));
    expect(await listKanban(ws.ctx())).toEqual([]);
  });
});
