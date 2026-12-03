// Modèles d'e-mails (base blm_test, deux workspaces) : copie, utilisation, comptage, détachement, isolation, aucune Activité.
import { and, eq, sql } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { EMAIL_TEMPLATES_MAX } from "@/db/constants";
import { emailCampaigns, emailTemplates, organization } from "@/db/schema";
import { db } from "@/lib/db";
import { getStarterTemplate, STARTER_TEMPLATE_KEYS } from "@/server/email/starter-templates";
import { deleteCampaign, duplicateCampaign, getCampaign, updateCampaign } from "@/server/services/email-campaigns";
import {
  createCampaignFromStarter,
  createCampaignFromTemplate,
  deleteTemplate,
  listTemplates,
  previewTemplate,
  renameTemplate,
  saveCampaignAsTemplate,
} from "@/server/services/email-templates";
import { createReadyCampaign, SAMPLE_CONTENT } from "@/test/email-fixtures";
import {
  cleanup,
  count as countRows,
  createTestWorkspace,
  sqlState,
  type TestWorkspace,
  uniqueSuffix,
} from "@/test/helpers";

let a: TestWorkspace;
let b: TestWorkspace;
beforeEach(async () => {
  a = await createTestWorkspace("tpl-a");
  b = await createTestWorkspace("tpl-b");
});
afterEach(cleanup);

const campaignRow = async (id: string) => {
  const [row] = await db.select().from(emailCampaigns).where(eq(emailCampaigns.id, id));
  if (!row) throw new Error("campagne absente");
  return row;
};
const templateRow = async (id: string) => {
  const [row] = await db.select().from(emailTemplates).where(eq(emailTemplates.id, id));
  return row ?? null;
};
const activities = (ws: TestWorkspace) => countRows("interactions", sql`workspace_id = ${ws.workspaceId}`);

/** Campagne prête (objet, aperçu, SAMPLE_CONTENT) enregistrée comme Modèle ; renvoie les deux identifiants. */
async function seedTemplate(ws: TestWorkspace, name = `Modèle ${uniqueSuffix()}`) {
  const campaignId = await createReadyCampaign(ws);
  const saved = await saveCampaignAsTemplate(ws.ctx(), { campaignId, name });
  if (!saved.success) throw new Error(`modèle non créé : ${saved.error}`);
  return { campaignId, templateId: saved.data.id };
}

async function useTemplate(ws: TestWorkspace, templateId: string): Promise<string> {
  const used = await createCampaignFromTemplate(ws.ctx(), templateId);
  if (!used.success) throw new Error(`utilisation impossible : ${used.error}`);
  return used.data.id;
}

describe("enregistrer une Campagne comme Modèle", () => {
  it("copie exacte de l'objet, du texte d'aperçu et du contenu ; aucun ciblage copié", async () => {
    const { campaignId, templateId } = await seedTemplate(a, "Newsletter mensuelle");
    const source = await campaignRow(campaignId);
    const template = await templateRow(templateId);
    expect(template).toMatchObject({
      workspaceId: a.workspaceId,
      name: "Newsletter mensuelle",
      subject: source.subject,
      previewText: source.previewText,
      content: SAMPLE_CONTENT,
      createdBy: a.userId,
    });
    expect(template).not.toHaveProperty("targetMode");
  });

  it("une Campagne envoyée est acceptée", async () => {
    const campaignId = await createReadyCampaign(a);
    await db
      .update(emailCampaigns)
      .set({ status: "sent", launchedAt: new Date(), completedAt: new Date() })
      .where(eq(emailCampaigns.id, campaignId));
    const saved = await saveCampaignAsTemplate(a.ctx(), { campaignId, name: "Depuis une envoyée" });
    expect(saved.success).toBe(true);
  });

  it("contenu vide refusé (VALIDATION, content_empty), contenu illisible refusé (content_invalid)", async () => {
    const empty = await createReadyCampaign(a);
    await db
      .update(emailCampaigns)
      .set({ content: { version: 1, firstNameFallback: "", blocks: [] } })
      .where(eq(emailCampaigns.id, empty));
    expect(await saveCampaignAsTemplate(a.ctx(), { campaignId: empty, name: "Vide" })).toMatchObject({
      success: false,
      code: "VALIDATION",
      error: "Ajoutez au moins un bloc avant d'enregistrer un Modèle",
      details: { reason: "content_empty" },
    });

    const broken = await createReadyCampaign(a);
    await db
      .update(emailCampaigns)
      .set({ content: { version: 99 } })
      .where(eq(emailCampaigns.id, broken));
    expect(await saveCampaignAsTemplate(a.ctx(), { campaignId: broken, name: "Cassé" })).toMatchObject({
      success: false,
      code: "VALIDATION",
      details: { reason: "content_invalid" },
    });
    expect(await countRows("email_templates", sql`workspace_id = ${a.workspaceId}`)).toBe(0);
  });

  it("nom en double sans tenir compte de la casse : NAME_TAKEN ; le même nom reste libre dans un autre workspace", async () => {
    await seedTemplate(a, "Newsletter");
    const campaignId = await createReadyCampaign(a);
    expect(await saveCampaignAsTemplate(a.ctx(), { campaignId, name: "NEWSLETTER" })).toMatchObject({
      success: false,
      code: "NAME_TAKEN",
    });
    const { templateId } = await seedTemplate(b, "newsletter");
    expect(templateId).toBeTruthy();
  });

  it(`le ${EMAIL_TEMPLATES_MAX + 1}e Modèle est refusé`, async () => {
    await db.insert(emailTemplates).values(
      Array.from({ length: EMAIL_TEMPLATES_MAX }, (_, i) => ({
        workspaceId: a.workspaceId,
        name: `Lot ${i}`,
        content: SAMPLE_CONTENT,
      })),
    );
    const campaignId = await createReadyCampaign(a);
    expect(await saveCampaignAsTemplate(a.ctx(), { campaignId, name: "Un de trop" })).toMatchObject({
      success: false,
      code: "VALIDATION",
      error: `${EMAIL_TEMPLATES_MAX} Modèles au maximum : supprimez-en un`,
      details: { reason: "template_limit" },
    });
    // La limite est par workspace
    expect((await seedTemplate(b)).templateId).toBeTruthy();
  });
});

describe("utiliser un Modèle", () => {
  it("brouillon créé avec le contenu du Modèle, template_id posé, ciblage vide", async () => {
    const { templateId } = await seedTemplate(a, "Bienvenue");
    const template = await templateRow(templateId);
    const id = await useTemplate(a, templateId);
    const created = await campaignRow(id);
    expect(created).toMatchObject({
      workspaceId: a.workspaceId,
      name: "Bienvenue",
      status: "draft",
      subject: template?.subject,
      previewText: template?.previewText,
      content: SAMPLE_CONTENT,
      templateId,
      targetMode: null,
      targetSegmentId: null,
      targetTagIds: [],
      createdBy: a.userId,
    });
  });

  it("modifier ensuite la Campagne ne change pas le Modèle", async () => {
    const { templateId } = await seedTemplate(a);
    const before = await templateRow(templateId);
    const id = await useTemplate(a, templateId);
    const updated = await updateCampaign(a.ctx(), {
      campaignId: id,
      subject: "Autre objet",
      content: { ...SAMPLE_CONTENT, blocks: [{ id: "x", type: "divider" }] },
    });
    expect(updated.success).toBe(true);
    expect(await templateRow(templateId)).toEqual(before);
  });

  it("renommer le Modèle ne change ni le contenu ni l'updated_at de la Campagne", async () => {
    const { templateId } = await seedTemplate(a, "Ancien nom");
    const id = await useTemplate(a, templateId);
    const before = await campaignRow(id);
    expect(await renameTemplate(a.ctx(), { templateId, name: "Nouveau nom" })).toEqual({
      success: true,
      data: { id: templateId },
    });
    expect((await templateRow(templateId))?.name).toBe("Nouveau nom");
    expect(await campaignRow(id)).toEqual(before);
  });

  it("supprimer le Modèle : template_id nul, Campagne intacte (contenu et updated_at conservés)", async () => {
    const { campaignId: source, templateId } = await seedTemplate(a);
    const first = await useTemplate(a, templateId);
    const second = await useTemplate(a, templateId);
    // updated_at volontairement ancien : il doit survivre au détachement
    const old = new Date("2026-01-15T10:00:00Z");
    await db.update(emailCampaigns).set({ updatedAt: old }).where(eq(emailCampaigns.id, first));
    const beforeFirst = await campaignRow(first);
    const beforeSecond = await campaignRow(second);
    const beforeSource = await campaignRow(source);

    expect(await deleteTemplate(a.ctx(), templateId)).toEqual({
      success: true,
      data: { id: templateId, detachedCount: 2 },
    });
    expect(await templateRow(templateId)).toBeNull();
    expect(await campaignRow(first)).toEqual({ ...beforeFirst, templateId: null });
    expect((await campaignRow(first)).updatedAt).toEqual(old);
    expect(await campaignRow(second)).toEqual({ ...beforeSecond, templateId: null });
    expect(await campaignRow(source)).toEqual(beforeSource);
  });

  it("Modèle illisible : VALIDATION, aucune Campagne créée", async () => {
    const { templateId } = await seedTemplate(a);
    await db
      .update(emailTemplates)
      .set({ content: { version: 2 } })
      .where(eq(emailTemplates.id, templateId));
    const before = await countRows("email_campaigns", sql`workspace_id = ${a.workspaceId}`);
    expect(await createCampaignFromTemplate(a.ctx(), templateId)).toMatchObject({
      success: false,
      code: "VALIDATION",
      error: "Ce Modèle n'est plus lisible",
    });
    expect(await countRows("email_campaigns", sql`workspace_id = ${a.workspaceId}`)).toBe(before);
    // La liste reste lisible : silhouette vide
    const listed = (await listTemplates(a.ctx())).find((t) => t.id === templateId);
    expect(listed?.blockTypes).toEqual([]);
  });
});

describe("liste et comptage des utilisations", () => {
  it("usageCount = N ; Campagne supprimée sortie du compte ; Campagne dupliquée non comptée", async () => {
    const { templateId } = await seedTemplate(a, "Compté");
    const ids = [await useTemplate(a, templateId), await useTemplate(a, templateId), await useTemplate(a, templateId)];
    const usage = async () => (await listTemplates(a.ctx())).find((t) => t.id === templateId)?.usageCount;
    expect(await usage()).toBe(3);

    expect((await deleteCampaign(a.ctx(), ids[0] as string)).success).toBe(true);
    expect(await usage()).toBe(2);

    const duplicated = await duplicateCampaign(a.ctx(), ids[1] as string);
    expect(duplicated.success).toBe(true);
    if (!duplicated.success) return;
    expect((await campaignRow(duplicated.data.id)).templateId).toBeNull();
    expect(await usage()).toBe(2);
  });

  it("forme exposée : blockTypes (silhouette), objet, date ; tri par mise à jour décroissante ; 0 si jamais utilisé", async () => {
    const first = await seedTemplate(a, "Premier");
    const second = await seedTemplate(a, "Second");
    await db
      .update(emailTemplates)
      .set({ updatedAt: new Date("2026-01-01T00:00:00Z") })
      .where(eq(emailTemplates.id, first.templateId));
    const list = await listTemplates(a.ctx());
    expect(list.map((t) => t.id)).toEqual([second.templateId, first.templateId]);
    expect(list[0]).toEqual({
      id: second.templateId,
      name: "Second",
      subject: "Bonjour {{prenom}}, nos nouvelles",
      blockTypes: ["heading", "text", "button"],
      usageCount: 0,
      updatedAt: expect.any(String),
    });
    expect(list[1]?.updatedAt).toBe("2026-01-01T00:00:00.000Z");
  });
});

describe("isolation entre workspaces", () => {
  it("la liste de A ne contient aucun Modèle de B ; le compteur de A ignore les Campagnes de B", async () => {
    const own = await seedTemplate(a);
    await useTemplate(a, own.templateId);
    const foreign = await seedTemplate(b);
    await useTemplate(b, foreign.templateId);
    await useTemplate(b, foreign.templateId);
    const list = await listTemplates(a.ctx());
    expect(list.map((t) => t.id)).toEqual([own.templateId]);
    expect(list[0]?.usageCount).toBe(1);
  });

  it("enregistrer depuis une Campagne de B, utiliser, renommer ou supprimer un Modèle de B : NOT_FOUND sans effet", async () => {
    const foreign = await seedTemplate(b, "Modèle de B");
    const foreignUse = await useTemplate(b, foreign.templateId);
    const beforeTemplate = await templateRow(foreign.templateId);
    const beforeCampaign = await campaignRow(foreignUse);
    const templatesBefore = await countRows("email_templates", sql`true`);
    const campaignsBefore = await countRows("email_campaigns", sql`true`);

    for (const result of [
      await saveCampaignAsTemplate(a.ctx(), { campaignId: foreign.campaignId, name: "Vol" }),
      await createCampaignFromTemplate(a.ctx(), foreign.templateId),
      await renameTemplate(a.ctx(), { templateId: foreign.templateId, name: "Piraté" }),
      await deleteTemplate(a.ctx(), foreign.templateId),
    ]) {
      expect(result).toMatchObject({ success: false, code: "NOT_FOUND", error: "Introuvable" });
    }
    expect(await templateRow(foreign.templateId)).toEqual(beforeTemplate);
    expect(await campaignRow(foreignUse)).toEqual(beforeCampaign);
    expect(await countRows("email_templates", sql`true`)).toBe(templatesBefore);
    expect(await countRows("email_campaigns", sql`true`)).toBe(campaignsBefore);
  });

  it("identifiant inconnu : NOT_FOUND", async () => {
    const unknown = crypto.randomUUID();
    expect(await createCampaignFromTemplate(a.ctx(), unknown)).toMatchObject({ code: "NOT_FOUND" });
    expect(await renameTemplate(a.ctx(), { templateId: unknown, name: "X" })).toMatchObject({ code: "NOT_FOUND" });
    expect(await deleteTemplate(a.ctx(), unknown)).toMatchObject({ code: "NOT_FOUND" });
  });

  it("la base refuse une Campagne de A dont template_id est un Modèle de B (23503)", async () => {
    const foreign = await seedTemplate(b);
    expect(
      await sqlState(() =>
        db
          .insert(emailCampaigns)
          .values({ workspaceId: a.workspaceId, name: "Fraude", templateId: foreign.templateId }),
      ),
    ).toBe("23503");
    const own = await createReadyCampaign(a);
    expect(
      await sqlState(() =>
        db.update(emailCampaigns).set({ templateId: foreign.templateId }).where(eq(emailCampaigns.id, own)),
      ),
    ).toBe("23503");
  });

  it("la base refuse la suppression directe d'un Modèle encore utilisé (NO ACTION)", async () => {
    const { templateId } = await seedTemplate(a);
    await useTemplate(a, templateId);
    expect(await sqlState(() => db.delete(emailTemplates).where(eq(emailTemplates.id, templateId)))).toBe("23503");
  });

  it("supprimer un workspace qui possède un Modèle utilisé par une Campagne réussit (cascades malgré NO ACTION)", async () => {
    const { templateId } = await seedTemplate(a);
    const used = await useTemplate(a, templateId);
    expect(await sqlState(() => db.delete(organization).where(eq(organization.id, a.workspaceId)))).toBeNull();
    expect(await templateRow(templateId)).toBeNull();
    expect(await db.select({ id: emailCampaigns.id }).from(emailCampaigns).where(eq(emailCampaigns.id, used))).toEqual(
      [],
    );
    // B n'est pas touché
    expect(await countRows("organization", sql`id = ${b.workspaceId}`)).toBe(1);
  });
});

describe("aucune Activité", () => {
  it("le nombre d'Activités est inchangé après chaque opération", async () => {
    const before = await activities(a);
    const { templateId } = await seedTemplate(a);
    expect(await activities(a)).toBe(before);
    await useTemplate(a, templateId);
    expect(await activities(a)).toBe(before);
    await renameTemplate(a.ctx(), { templateId, name: "Renommé" });
    expect(await activities(a)).toBe(before);
    await deleteTemplate(a.ctx(), templateId);
    expect(await activities(a)).toBe(before);
    expect(
      await db
        .select({ id: emailTemplates.id })
        .from(emailTemplates)
        .where(and(eq(emailTemplates.workspaceId, a.workspaceId), eq(emailTemplates.id, templateId))),
    ).toEqual([]);
  });
});

describe("Modèles de départ (ADR 008 §19)", () => {
  it("crée un brouillon du workspace du contexte, copie exacte de la constante, template_id nul, ciblage vide", async () => {
    const starter = getStarterTemplate("starter:invitation-atelier");
    if (!starter) throw new Error("Modèle de départ absent");
    const created = await createCampaignFromStarter(a.ctx("editor"), "starter:invitation-atelier");
    expect(created.success).toBe(true);
    if (!created.success) return;
    const row = await campaignRow(created.data.id);
    expect(row).toMatchObject({
      workspaceId: a.workspaceId,
      name: "Invitation à un atelier",
      subject: starter.subject,
      previewText: starter.previewText,
      content: starter.content,
      status: "draft",
      templateId: null,
      targetMode: null,
      targetSegmentId: null,
      targetTagIds: [],
      createdBy: a.userId,
    });
    expect((await getCampaign(a.ctx(), created.data.id))?.selectionCount).toBe(0);
  });

  it("chaque clé publiée crée un brouillon lisible", async () => {
    for (const key of STARTER_TEMPLATE_KEYS) {
      const created = await createCampaignFromStarter(a.ctx(), key);
      expect(created.success).toBe(true);
      if (!created.success) continue;
      expect((await getCampaign(a.ctx(), created.data.id))?.isContentInvalid).toBe(false);
    }
  });

  it("copie, jamais de lien vivant : modifier la Campagne ne change pas la constante", async () => {
    const starter = getStarterTemplate("starter:newsletter-mensuelle");
    const snapshot = structuredClone(starter);
    const created = await createCampaignFromStarter(a.ctx(), "starter:newsletter-mensuelle");
    if (!created.success) throw new Error("brouillon non créé");
    const updated = await updateCampaign(a.ctx(), {
      campaignId: created.data.id,
      name: "Ma newsletter de mars",
      subject: "Les nouvelles de mars",
      content: SAMPLE_CONTENT,
    });
    expect(updated.success).toBe(true);
    expect(getStarterTemplate("starter:newsletter-mensuelle")).toEqual(snapshot);
  });

  it("aucun Modèle ni Activité créé ; deux utilisations = deux brouillons indépendants", async () => {
    const templatesBefore = await countRows("email_templates", sql`workspace_id = ${a.workspaceId}`);
    const activitiesBefore = await activities(a);
    const first = await createCampaignFromStarter(a.ctx(), "starter:annonce-offre");
    const second = await createCampaignFromStarter(a.ctx(), "starter:annonce-offre");
    expect(first.success && second.success && first.data.id !== second.data.id).toBe(true);
    expect(await countRows("email_templates", sql`workspace_id = ${a.workspaceId}`)).toBe(templatesBefore);
    expect(await activities(a)).toBe(activitiesBefore);
  });

  it("isolation : le brouillon n'existe que dans le workspace du contexte (NOT_FOUND ailleurs)", async () => {
    const created = await createCampaignFromStarter(a.ctx(), "starter:temoignage-client");
    if (!created.success) throw new Error("brouillon non créé");
    expect(await getCampaign(b.ctx(), created.data.id)).toBeNull();
    expect(await countRows("email_campaigns", sql`workspace_id = ${b.workspaceId}`)).toBe(0);
    expect(await deleteCampaign(b.ctx(), created.data.id)).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect((await campaignRow(created.data.id)).workspaceId).toBe(a.workspaceId);
  });

  it("clé inconnue (appel direct du service, hors Zod) : VALIDATION, rien créé", async () => {
    const before = await countRows("email_campaigns", sql`workspace_id = ${a.workspaceId}`);
    const result = await createCampaignFromStarter(
      a.ctx(),
      "starter:inconnu" as (typeof STARTER_TEMPLATE_KEYS)[number],
    );
    expect(result).toMatchObject({ success: false, code: "VALIDATION" });
    expect(await countRows("email_campaigns", sql`workspace_id = ${a.workspaceId}`)).toBe(before);
  });
});

describe("aperçu d'un Modèle (service)", () => {
  it("clé de départ inconnue (appel direct du service, hors Zod) : VALIDATION, rien créé", async () => {
    const before = await countRows("email_campaigns", sql`workspace_id = ${a.workspaceId}`);
    expect(
      await previewTemplate(a.ctx(), { starterKey: "starter:inconnu" as (typeof STARTER_TEMPLATE_KEYS)[number] }),
    ).toMatchObject({ success: false, code: "VALIDATION" });
    expect(await countRows("email_campaigns", sql`workspace_id = ${a.workspaceId}`)).toBe(before);
  });

  it("Modèle du workspace rendu sans toucher le Modèle (updated_at inchangé)", async () => {
    const { templateId } = await seedTemplate(a);
    const before = await templateRow(templateId);
    const result = await previewTemplate(a.ctx(), { templateId });
    expect(result.success && result.data.text).toContain("Bonjour Awa,");
    expect((await templateRow(templateId))?.updatedAt).toEqual(before?.updatedAt);
  });
});
