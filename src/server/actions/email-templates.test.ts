// Actions des Modèles d'e-mails : session, validation Zod, rôles, revalidation, isolation par le contexte.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import { emailTemplates } from "@/db/schema";
import { db } from "@/lib/db";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { createReadyCampaign } from "@/test/email-fixtures";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

const { getWorkspaceContext, revalidatePath } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  createCampaignFromTemplateAction,
  deleteTemplateAction,
  listTemplatesAction,
  renameTemplateAction,
  saveCampaignAsTemplateAction,
} from "./email-templates";

let a: TestWorkspace;
let b: TestWorkspace;
const actAs = (ws: TestWorkspace | null, role: WorkspaceRole = "admin") =>
  getWorkspaceContext.mockResolvedValue(ws ? ws.ctx(role) : null);

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  revalidatePath.mockReset();
  a = await createTestWorkspace("tpl-act-a");
  b = await createTestWorkspace("tpl-act-b");
});
afterEach(cleanup);

async function seedTemplate(ws: TestWorkspace, name = `Modèle ${uniqueSuffix()}`): Promise<string> {
  actAs(ws, "admin");
  const campaignId = await createReadyCampaign(ws);
  const saved = await saveCampaignAsTemplateAction({ campaignId, name });
  if (!saved.success) throw new Error(`modèle non créé : ${saved.error}`);
  return saved.data.id;
}

const templateName = async (id: string) =>
  (await db.select({ name: emailTemplates.name }).from(emailTemplates).where(eq(emailTemplates.id, id)))[0]?.name ??
  null;

describe("session et validation", () => {
  it("non connecté : UNAUTHORIZED partout", async () => {
    actAs(null);
    const id = crypto.randomUUID();
    for (const result of [
      await listTemplatesAction(),
      await saveCampaignAsTemplateAction({ campaignId: id, name: "X" }),
      await createCampaignFromTemplateAction({ templateId: id }),
      await renameTemplateAction({ templateId: id, name: "X" }),
      await deleteTemplateAction({ templateId: id }),
    ]) {
      expect(result).toMatchObject({ success: false, code: "UNAUTHORIZED" });
    }
  });

  it("templateId non UUID, nom vide ou trop long : VALIDATION", async () => {
    actAs(a);
    const campaignId = await createReadyCampaign(a);
    const templateId = await seedTemplate(a, "Valide");
    for (const result of [
      await createCampaignFromTemplateAction({ templateId: "pas-un-uuid" }),
      await deleteTemplateAction({ templateId: "42" }),
      await renameTemplateAction({ templateId: "x", name: "Nom" }),
      await renameTemplateAction({ templateId, name: "   " }),
      await renameTemplateAction({ templateId, name: "a".repeat(121) }),
      await saveCampaignAsTemplateAction({ campaignId, name: "" }),
      await saveCampaignAsTemplateAction({ campaignId, name: "a".repeat(121) }),
      await saveCampaignAsTemplateAction({ campaignId: "nope", name: "Nom" }),
      await saveCampaignAsTemplateAction({ campaignId }),
      await saveCampaignAsTemplateAction(null),
    ]) {
      expect(result).toMatchObject({ success: false, code: "VALIDATION" });
    }
    expect(await templateName(templateId)).toBe("Valide");
  });

  it("nom rogné avant enregistrement ; 120 caractères acceptés", async () => {
    const templateId = await seedTemplate(a, "  Avec espaces  ");
    expect(await templateName(templateId)).toBe("Avec espaces");
    const long = "b".repeat(120);
    expect(await renameTemplateAction({ templateId, name: long })).toMatchObject({ success: true });
    expect(await templateName(templateId)).toBe(long);
  });
});

describe("rôles", () => {
  it("lecture seule : liste autorisée ; enregistrer, utiliser, renommer, supprimer refusés (FORBIDDEN)", async () => {
    const templateId = await seedTemplate(a, "Lu seulement");
    const campaignId = await createReadyCampaign(a);
    actAs(a, "viewer");
    revalidatePath.mockReset();
    const list = await listTemplatesAction();
    expect(list.success && list.data.map((t) => t.id)).toEqual([templateId]);
    for (const result of [
      await saveCampaignAsTemplateAction({ campaignId, name: "Interdit" }),
      await createCampaignFromTemplateAction({ templateId }),
      await renameTemplateAction({ templateId, name: "Interdit" }),
      await deleteTemplateAction({ templateId }),
    ]) {
      expect(result).toMatchObject({ success: false, code: "FORBIDDEN" });
    }
    expect(await templateName(templateId)).toBe("Lu seulement");
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("éditeur : enregistre, utilise et renomme ; suppression refusée (FORBIDDEN)", async () => {
    const campaignId = await createReadyCampaign(a);
    actAs(a, "editor");
    const saved = await saveCampaignAsTemplateAction({ campaignId, name: "Par l'éditeur" });
    expect(saved.success).toBe(true);
    if (!saved.success) return;
    const templateId = saved.data.id;
    expect((await createCampaignFromTemplateAction({ templateId })).success).toBe(true);
    expect(await renameTemplateAction({ templateId, name: "Renommé" })).toEqual({
      success: true,
      data: { id: templateId },
    });
    expect(await deleteTemplateAction({ templateId })).toMatchObject({ success: false, code: "FORBIDDEN" });
    expect(await templateName(templateId)).toBe("Renommé");
  });

  it("admin : supprime ; revalide Modèles et Campagnes", async () => {
    const templateId = await seedTemplate(a);
    revalidatePath.mockReset();
    actAs(a, "admin");
    expect(await deleteTemplateAction({ templateId })).toEqual({
      success: true,
      data: { id: templateId, detachedCount: 0 },
    });
    expect(revalidatePath).toHaveBeenCalledWith("/emails/modeles");
    expect(revalidatePath).toHaveBeenCalledWith("/emails/campagnes");
    expect(await templateName(templateId)).toBeNull();
  });
});

describe("isolation par le contexte", () => {
  it("le workspace vient de la session : A ne voit ni ne touche les Modèles de B", async () => {
    const foreign = await seedTemplate(b, "Modèle de B");
    await seedTemplate(a, "Modèle de A");
    actAs(a, "admin");
    const list = await listTemplatesAction({ workspaceId: b.workspaceId });
    expect(list.success && list.data.map((t) => t.name)).toEqual(["Modèle de A"]);
    for (const result of [
      await createCampaignFromTemplateAction({ templateId: foreign }),
      await renameTemplateAction({ templateId: foreign, name: "Piraté" }),
      await deleteTemplateAction({ templateId: foreign }),
    ]) {
      expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    }
    expect(await templateName(foreign)).toBe("Modèle de B");
  });

  it("NAME_TAKEN remonté par l'action (casse ignorée)", async () => {
    await seedTemplate(a, "Relance");
    const other = await seedTemplate(a, "Autre");
    actAs(a, "editor");
    expect(await renameTemplateAction({ templateId: other, name: "RELANCE" })).toMatchObject({
      success: false,
      code: "NAME_TAKEN",
      error: "Ce nom est déjà utilisé",
    });
  });
});
