// Actions des Modèles d'e-mails : session, validation Zod, rôles, revalidation, isolation par le contexte.
import { eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import { emailCampaigns, emailTemplates } from "@/db/schema";
import { db } from "@/lib/db";
import { STARTER_TEMPLATE_KEYS } from "@/server/email/starter-templates";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { createReadyCampaign, setupSender } from "@/test/email-fixtures";
import { cleanup, count as countRows, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

const { getWorkspaceContext, revalidatePath } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath }));

import {
  createCampaignFromStarterAction,
  createCampaignFromTemplateAction,
  deleteTemplateAction,
  listTemplatesAction,
  previewTemplateAction,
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

describe("Modèles de départ : createCampaignFromStarterAction", () => {
  const campaignOf = async (id: string) =>
    (
      await db
        .select({
          workspaceId: emailCampaigns.workspaceId,
          name: emailCampaigns.name,
          templateId: emailCampaigns.templateId,
        })
        .from(emailCampaigns)
        .where(eq(emailCampaigns.id, id))
    )[0] ?? null;

  it("admin et éditeur : brouillon créé dans le workspace de la session ; revalide Modèles et Campagnes", async () => {
    for (const role of ["admin", "editor"] as const) {
      actAs(a, role);
      revalidatePath.mockReset();
      const result = await createCampaignFromStarterAction({ starterKey: "starter:invitation-atelier" });
      expect(result.success).toBe(true);
      if (!result.success) return;
      expect(await campaignOf(result.data.id)).toEqual({
        workspaceId: a.workspaceId,
        name: "Invitation à un atelier",
        templateId: null,
      });
      expect(revalidatePath).toHaveBeenCalledWith("/emails/modeles");
      expect(revalidatePath).toHaveBeenCalledWith("/emails/campagnes");
    }
  });

  it("clé inconnue, absente ou mal typée : VALIDATION, rien créé", async () => {
    actAs(a, "admin");
    for (const input of [
      { starterKey: "starter:inconnu" },
      { starterKey: "newsletter-mensuelle" },
      { starterKey: crypto.randomUUID() },
      { starterKey: 42 },
      {},
      null,
    ]) {
      expect(await createCampaignFromStarterAction(input)).toMatchObject({ success: false, code: "VALIDATION" });
    }
    expect(
      await db
        .select({ id: emailCampaigns.id })
        .from(emailCampaigns)
        .where(eq(emailCampaigns.workspaceId, a.workspaceId)),
    ).toEqual([]);
  });

  it("lecture seule : FORBIDDEN, rien créé ni revalidé ; non connecté : UNAUTHORIZED", async () => {
    actAs(a, "viewer");
    revalidatePath.mockReset();
    expect(await createCampaignFromStarterAction({ starterKey: "starter:bienvenue-quiz" })).toMatchObject({
      success: false,
      code: "FORBIDDEN",
    });
    expect(revalidatePath).not.toHaveBeenCalled();
    actAs(null);
    expect(await createCampaignFromStarterAction({ starterKey: "starter:bienvenue-quiz" })).toMatchObject({
      success: false,
      code: "UNAUTHORIZED",
    });
    expect(
      await db
        .select({ id: emailCampaigns.id })
        .from(emailCampaigns)
        .where(eq(emailCampaigns.workspaceId, a.workspaceId)),
    ).toEqual([]);
  });

  it("isolation : un workspaceId glissé dans l'entrée est ignoré ; le brouillon appartient au workspace de la session", async () => {
    actAs(a, "editor");
    const result = await createCampaignFromStarterAction({
      starterKey: "starter:merci-apres-seance",
      workspaceId: b.workspaceId,
    });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect((await campaignOf(result.data.id))?.workspaceId).toBe(a.workspaceId);
    expect(
      await db
        .select({ id: emailCampaigns.id })
        .from(emailCampaigns)
        .where(eq(emailCampaigns.workspaceId, b.workspaceId)),
    ).toEqual([]);
  });
});

describe("Aperçu d'un Modèle : previewTemplateAction (aucune écriture)", () => {
  const TABLES = ["email_campaigns", "email_templates", "interactions", "email_messages", "email_usage"] as const;
  /** Nombre de lignes des deux workspaces dans chaque table susceptible d'être écrite par erreur. */
  const snapshot = async () =>
    Promise.all(
      TABLES.map((table) => countRows(table, sql`workspace_id in (${a.workspaceId}::uuid, ${b.workspaceId}::uuid)`)),
    );

  it("Modèle du workspace : objet, titre, « Bonjour Awa, », pied de page légal ; rien écrit ni revalidé", async () => {
    const templateId = await seedTemplate(a, "Newsletter");
    await setupSender(a);
    actAs(a, "editor");
    revalidatePath.mockReset();
    const before = await snapshot();
    const result = await previewTemplateAction({ templateId });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(Object.keys(result.data).sort()).toEqual(["html", "subject", "text"]);
    expect(result.data.subject).toBe("Bonjour Awa, nos nouvelles");
    expect(result.data.html).toContain("Notre newsletter");
    expect(result.data.html).toContain("<span>Bonjour </span><span>Awa</span><span>, voici les nouvelles.</span>");
    expect(result.data.html).toContain("BLM Consulting SAS");
    expect(result.data.text).toContain("Bonjour Awa, voici les nouvelles.");
    expect(await snapshot()).toEqual(before);
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("Modèle de départ : rendu de la constante avec le prénom d'exemple ; aucun brouillon créé", async () => {
    actAs(a, "admin");
    const before = await snapshot();
    const result = await previewTemplateAction({ starterKey: "starter:newsletter-mensuelle" });
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.subject).toBe("Les nouvelles de [mois], et un conseil pour vous");
    expect(result.data.html).toContain("Les nouvelles de [mois]");
    expect(result.data.html).toContain("<span>Awa</span>");
    expect(result.data.text).toContain("Bonjour Awa,");
    // Expéditeur non renseigné : pied de page indicatif, l'aperçu reste possible
    expect(result.data.html).toContain("Raison sociale à renseigner");
    expect(await snapshot()).toEqual(before);
  });

  it("chaque Modèle de départ publié a un aperçu", async () => {
    actAs(a, "viewer");
    for (const starterKey of STARTER_TEMPLATE_KEYS) {
      expect(await previewTemplateAction({ starterKey })).toMatchObject({ success: true });
    }
  });

  it("isolation : un Modèle de B donne NOT_FOUND à A (workspaceId glissé dans l'entrée refusé) ; inconnu : NOT_FOUND", async () => {
    const foreign = await seedTemplate(b, "Modèle de B");
    actAs(a, "admin");
    const before = await snapshot();
    expect(await previewTemplateAction({ templateId: foreign })).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await previewTemplateAction({ templateId: crypto.randomUUID() })).toMatchObject({
      success: false,
      code: "NOT_FOUND",
    });
    expect(await previewTemplateAction({ templateId: foreign, workspaceId: b.workspaceId })).toMatchObject({
      success: false,
      code: "VALIDATION",
    });
    expect(await snapshot()).toEqual(before);
  });

  it("rôles : lecture seule autorisée ; session absente : UNAUTHORIZED", async () => {
    const templateId = await seedTemplate(a);
    actAs(a, "viewer");
    expect(await previewTemplateAction({ templateId })).toMatchObject({ success: true });
    expect(await previewTemplateAction({ starterKey: "starter:bienvenue-quiz" })).toMatchObject({ success: true });
    actAs(null);
    expect(await previewTemplateAction({ templateId })).toMatchObject({ success: false, code: "UNAUTHORIZED" });
    expect(await previewTemplateAction({ starterKey: "starter:bienvenue-quiz" })).toMatchObject({
      success: false,
      code: "UNAUTHORIZED",
    });
  });

  it("Zod : entrée vide, deux champs à la fois, UUID invalide, clé inconnue : VALIDATION", async () => {
    const templateId = await seedTemplate(a);
    actAs(a, "admin");
    for (const input of [
      {},
      null,
      undefined,
      { templateId, starterKey: "starter:bienvenue-quiz" },
      { templateId: "pas-un-uuid" },
      { templateId: 42 },
      { starterKey: "starter:inconnu" },
      { starterKey: templateId },
      { templateId: "starter:bienvenue-quiz" },
    ]) {
      expect(await previewTemplateAction(input)).toMatchObject({ success: false, code: "VALIDATION" });
    }
  });

  it("contenu stocké illisible : VALIDATION / content_invalid, rien écrit", async () => {
    const templateId = await seedTemplate(a);
    await db
      .update(emailTemplates)
      .set({ content: { version: 2 } })
      .where(eq(emailTemplates.id, templateId));
    actAs(a, "editor");
    const before = await snapshot();
    expect(await previewTemplateAction({ templateId })).toMatchObject({
      success: false,
      code: "VALIDATION",
      details: { reason: "content_invalid" },
    });
    expect(await snapshot()).toEqual(before);
  });
});
