// Actions des Séquences : session, validation Zod, rôles (read / write / send / delete), isolation entre workspaces.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import { emailSequences } from "@/db/schema";
import { db } from "@/lib/db";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { setupSender } from "@/test/email-fixtures";
import { cleanup, createTestWorkspace, type TestWorkspace } from "@/test/helpers";
import { createPublishedQuiz } from "@/test/quiz-fixtures";
import { createActiveSequence, createDraftSequence } from "@/test/sequence-fixtures";

const { getWorkspaceContext, revalidatePath } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  activateSequenceAction,
  addSequenceStepAction,
  createSequenceAction,
  deleteSequenceAction,
  deleteSequenceStepAction,
  getSequenceAction,
  listSequencesAction,
  moveSequenceStepAction,
  pauseSequenceAction,
  previewSequenceStepAction,
  renameSequenceAction,
  updateSequenceSettingsAction,
  updateSequenceStepAction,
} from "./email-sequences";

let a: TestWorkspace;
let b: TestWorkspace;
const actAs = (ws: TestWorkspace | null, role: WorkspaceRole = "admin") =>
  getWorkspaceContext.mockResolvedValue(ws ? ws.ctx(role) : null);

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  revalidatePath.mockReset();
  a = await createTestWorkspace("seq-act-a");
  b = await createTestWorkspace("seq-act-b");
  await setupSender(a);
  await setupSender(b);
});
afterEach(cleanup);

describe("session et validation", () => {
  it("non connecté : UNAUTHORIZED ; identifiant non UUID ou heure hors bornes : VALIDATION", async () => {
    actAs(null);
    expect(await listSequencesAction()).toMatchObject({ code: "UNAUTHORIZED" });
    expect(await createSequenceAction({})).toMatchObject({ code: "UNAUTHORIZED" });
    actAs(a);
    expect(await getSequenceAction({ sequenceId: "42" })).toMatchObject({ code: "VALIDATION" });
    const { sequenceId } = await createDraftSequence(a);
    expect(await updateSequenceSettingsAction({ sequenceId, sendHour: 3 })).toMatchObject({ code: "VALIDATION" });
    expect(await updateSequenceSettingsAction({ sequenceId, sendHour: 22 })).toMatchObject({ code: "VALIDATION" });
    expect(await addSequenceStepAction({ sequenceId, afterStepId: null, delayDays: 366 })).toMatchObject({
      code: "VALIDATION",
    });
    expect(await renameSequenceAction({ sequenceId, name: "   " })).toMatchObject({ code: "VALIDATION" });
  });
});

describe("rôles", () => {
  it("lecture seule : consulter et aperçu seulement", async () => {
    const { sequenceId, stepIds } = await createDraftSequence(a);
    const stepId = stepIds[0] as string;
    actAs(a, "viewer");
    expect(await listSequencesAction()).toMatchObject({ success: true });
    expect(await getSequenceAction({ sequenceId })).toMatchObject({ success: true });
    expect(await previewSequenceStepAction({ sequenceId, stepId })).toMatchObject({ success: true });
    for (const result of [
      await createSequenceAction({}),
      await renameSequenceAction({ sequenceId, name: "X" }),
      await updateSequenceStepAction({ sequenceId, stepId, subject: "x" }),
      await addSequenceStepAction({ sequenceId, afterStepId: null }),
      await deleteSequenceStepAction({ sequenceId, stepId }),
      await moveSequenceStepAction({ sequenceId, stepId, direction: "down" }),
      await activateSequenceAction({ sequenceId }),
      await pauseSequenceAction({ sequenceId }),
      await deleteSequenceAction({ sequenceId }),
    ]) {
      expect(result).toMatchObject({ success: false, code: "FORBIDDEN" });
    }
  });

  it("éditeur : rédige, mais ni activer, ni mettre en pause, ni supprimer", async () => {
    const { sequenceId, stepIds } = await createDraftSequence(a);
    actAs(a, "editor");
    expect(await createSequenceAction({ name: "Par l'éditeur" })).toMatchObject({ success: true });
    expect(
      await updateSequenceStepAction({ sequenceId, stepId: stepIds[0], subject: "Bonjour {{prenom}}" }),
    ).toMatchObject({ success: true });
    expect(revalidatePath).toHaveBeenCalledWith("/emails/sequences");
    expect(await activateSequenceAction({ sequenceId })).toMatchObject({ code: "FORBIDDEN" });
    expect(await pauseSequenceAction({ sequenceId })).toMatchObject({ code: "FORBIDDEN" });
    expect(await deleteSequenceAction({ sequenceId })).toMatchObject({ code: "FORBIDDEN" });
  });

  it("admin : active, met en pause, réactive, supprime", async () => {
    const { sequenceId } = await createDraftSequence(a);
    actAs(a, "admin");
    expect(await activateSequenceAction({ sequenceId })).toMatchObject({ success: true });
    expect(await pauseSequenceAction({ sequenceId })).toMatchObject({ success: true });
    expect(await activateSequenceAction({ sequenceId })).toMatchObject({ success: true });
    expect(await deleteSequenceAction({ sequenceId })).toMatchObject({ success: true, data: { activeEnrollments: 0 } });
  });
});

describe("isolation (Séquence de B vue depuis A)", () => {
  it("détail, modification, activation, pause, suppression, aperçu : NOT_FOUND ; liste sans elle ; rien ne change", async () => {
    const { sequenceId, stepIds } = await createActiveSequence(b);
    const stepId = stepIds[0] as string;
    actAs(a, "admin");
    expect(await listSequencesAction()).toEqual({ success: true, data: [] });
    for (const result of [
      await getSequenceAction({ sequenceId }),
      await renameSequenceAction({ sequenceId, name: "Volée" }),
      await updateSequenceSettingsAction({ sequenceId, sendHour: 10 }),
      await updateSequenceStepAction({ sequenceId, stepId, subject: "x" }),
      await addSequenceStepAction({ sequenceId, afterStepId: null }),
      await deleteSequenceStepAction({ sequenceId, stepId }),
      await moveSequenceStepAction({ sequenceId, stepId, direction: "down" }),
      await activateSequenceAction({ sequenceId }),
      await pauseSequenceAction({ sequenceId }),
      await deleteSequenceAction({ sequenceId }),
      await previewSequenceStepAction({ sequenceId, stepId }),
    ]) {
      expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    }
    const [row] = await db.select().from(emailSequences).where(eq(emailSequences.id, sequenceId));
    expect(row).toMatchObject({ status: "active", name: expect.not.stringMatching("Volée") });
  });

  it("déclencheur : Étiquette ou quiz d'un autre workspace refusés (NOT_FOUND)", async () => {
    const { quizId: quizOfB } = await createPublishedQuiz(b);
    actAs(a, "admin");
    const created = await createSequenceAction({});
    if (!created.success) throw new Error("création");
    const sequenceId = created.data.id;
    expect(
      await updateSequenceSettingsAction({ sequenceId, trigger: { type: "tag_added", tagId: b.tagIds[0] } }),
    ).toMatchObject({ code: "NOT_FOUND" });
    expect(
      await updateSequenceSettingsAction({ sequenceId, trigger: { type: "quiz_completed", quizId: quizOfB } }),
    ).toMatchObject({ code: "NOT_FOUND" });
    expect(
      await updateSequenceSettingsAction({ sequenceId, trigger: { type: "tag_added", tagId: a.tagIds[0] } }),
    ).toMatchObject({ success: true });
  });
});
