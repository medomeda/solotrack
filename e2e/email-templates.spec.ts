// Épic 3.3 Modèles réutilisables (spec Phase 3 §12.5) : enregistrer une Campagne comme Modèle, l'utiliser pour en créer
// une autre, compteur d'utilisations, choix à la création, renommer, supprimer sans toucher les Campagnes ; rôles.
import { test as base, expect, type Page } from "@playwright/test";

import { campaignSnapshot, countCampaigns, countTemplates, resetEmails, setSender } from "./emails-db";
import { createCampaignDraft, email } from "./emails-flow";
import { AUTH_STATE_PATH, resetContacts } from "./helpers";
import { setRole } from "./segmentation-db";

// Aucun dialogue natif ne doit s'ouvrir pendant les parcours.
const test = base.extend<{ nativeDialogs: string[] }>({
  nativeDialogs: [
    async ({ page }, use) => {
      const seen: string[] = [];
      page.on("dialog", (dialog) => {
        seen.push(`${dialog.type()} : ${dialog.message()}`);
        void dialog.dismiss();
      });
      await use(seen);
      expect(seen, "dialogues natifs du navigateur déclenchés").toEqual([]);
    },
    { auto: true },
  ],
});

test.use({ storageState: AUTH_STATE_PATH });

async function cleanUp() {
  await setRole(email(), "admin");
  await resetEmails(email());
  await resetContacts(email());
}
test.beforeEach(async () => {
  await cleanUp();
  await setSender(email(), true);
});
test.afterEach(cleanUp);

const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: text });
const card = (page: Page, name: string) =>
  page.getByTestId("template-card").filter({ has: page.getByRole("heading", { name, exact: true }) });

/** Depuis l'éditeur d'une Campagne : « Enregistrer comme Modèle » sous le nom donné. */
async function saveAsTemplate(page: Page, name: string): Promise<void> {
  await page.getByRole("button", { name: "Enregistrer comme Modèle" }).click();
  const dialog = page.getByRole("dialog", { name: "Enregistrer comme Modèle" });
  await dialog.getByLabel("Nom du Modèle").fill(name);
  await dialog.getByRole("button", { name: "Enregistrer le Modèle" }).click();
  await expect(toast(page, `Modèle « ${name} » enregistré`)).toBeVisible();
  await expect(dialog).toHaveCount(0);
}

/** Campagne source : objet, titre et séparateur ; renvoie son identifiant (l'éditeur reste ouvert). */
async function createSourceCampaign(page: Page): Promise<string> {
  const id = await createCampaignDraft(page, "Newsletter de décembre", "Bonjour {{prenom}}, les nouvelles de décembre");
  await page.getByRole("button", { name: "Séparateur", exact: true }).click();
  await expect(page.getByRole("button", { name: "Retirer le bloc 2 (Séparateur)" })).toBeVisible();
  await expect(page.getByText(/Enregistré à/)).toBeVisible();
  return id;
}

test.describe("Modèles d'e-mails", () => {
  test("enregistrer un Modèle depuis une Campagne puis le réutiliser, le renommer et le supprimer", async ({
    page,
  }, testInfo) => {
    const sourceId = await createSourceCampaign(page);
    const source = await campaignSnapshot(email(), sourceId);
    await saveAsTemplate(page, "Newsletter type");

    // Le Modèle apparaît dans Emails > Modèles, jamais utilisé
    await page.goto("/emails");
    await page.getByRole("navigation", { name: "Emails" }).getByRole("link", { name: "Modèles" }).click();
    await expect(page).toHaveURL(/\/emails\/modeles$/);
    await expect(page.getByRole("heading", { name: "Modèles", level: 1 })).toBeVisible();
    const template = card(page, "Newsletter type");
    await expect(template).toBeVisible();
    await expect(template).toContainText("Objet : Bonjour {{prenom}}, les nouvelles de décembre");
    await expect(template).toContainText("Pas encore utilisé");
    await page.screenshot({ path: testInfo.outputPath("modeles-liste.png"), fullPage: true });

    // « Utiliser » : un brouillon s'ouvre avec le même objet et les mêmes blocs
    await template.getByRole("button", { name: "Utiliser le Modèle Newsletter type" }).click();
    await expect(toast(page, "Brouillon créé depuis le Modèle « Newsletter type »")).toBeVisible();
    await expect(page).toHaveURL(/\/emails\/campagnes\/[0-9a-f-]{36}$/);
    const usedId = page.url().match(/campagnes\/([0-9a-f-]{36})/)?.[1] ?? "";
    expect(usedId).not.toBe(sourceId);
    await expect(page.getByLabel("Nom de la campagne")).toHaveValue("Newsletter type");
    await expect(page.getByLabel("Objet de l'e-mail")).toHaveValue("Bonjour {{prenom}}, les nouvelles de décembre");
    await expect(page.getByLabel("Texte du titre")).toHaveValue("Bonjour à toutes et à tous");
    await expect(page.getByRole("button", { name: "Retirer le bloc 1 (Titre)" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Retirer le bloc 2 (Séparateur)" })).toBeVisible();
    await expect(page.getByRole("button", { name: /^Retirer le bloc / })).toHaveCount(2);
    const used = await campaignSnapshot(email(), usedId);
    expect(used).toMatchObject({ status: "draft", subject: source?.subject, content: source?.content });
    expect(used?.templateId).toBeTruthy();

    // Retour aux Modèles : compteur à 1
    await page.goto("/emails/modeles");
    await expect(card(page, "Newsletter type")).toContainText("Utilisé dans 1 campagne");

    // « Nouvelle campagne » propose le Modèle (sans rien créer si l'on ferme)
    await page.goto("/emails");
    await page.getByRole("button", { name: "Nouvelle campagne" }).first().click();
    const chooser = page.getByRole("dialog", { name: "Nouvelle campagne" });
    await expect(chooser.getByRole("button", { name: "Partir d'une page vierge" })).toBeVisible();
    await expect(chooser.getByRole("button", { name: /Newsletter type\s*Utilisé dans 1 campagne/ })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("nouvelle-campagne-choix.png"), animations: "disabled" });
    await page.keyboard.press("Escape");
    await expect(chooser).toHaveCount(0);

    // Second Modèle, depuis le menu d'une Campagne de la liste ; le toast mène aux Modèles
    await page.goto("/emails/campagnes");
    await page.getByRole("button", { name: "Actions sur Newsletter de décembre" }).click();
    await page.getByRole("menuitem", { name: "Enregistrer comme Modèle" }).click();
    const saveDialog = page.getByRole("dialog", { name: "Enregistrer comme Modèle" });
    await expect(saveDialog.getByLabel("Nom du Modèle")).toHaveValue("Newsletter de décembre");
    await saveDialog.getByLabel("Nom du Modèle").fill("Relance type");
    await saveDialog.getByRole("button", { name: "Enregistrer le Modèle" }).click();
    await toast(page, "Modèle « Relance type » enregistré").getByRole("button", { name: "Voir les Modèles" }).click();
    await expect(page).toHaveURL(/\/emails\/modeles$/);
    expect(await countTemplates(email())).toBe(2);

    // Renommer : un nom déjà pris (casse ignorée) est refusé, puis un nom libre est accepté
    await card(page, "Newsletter type").getByRole("button", { name: "Autres actions sur Newsletter type" }).click();
    await page.getByRole("menuitem", { name: "Renommer" }).click();
    const rename = page.getByRole("dialog", { name: "Renommer le Modèle" });
    await expect(rename.getByLabel("Nom du Modèle")).toHaveValue("Newsletter type");
    await rename.getByLabel("Nom du Modèle").fill("RELANCE TYPE");
    await rename.getByRole("button", { name: "Renommer" }).click();
    await expect(rename.getByRole("alert")).toHaveText("Un Modèle porte déjà ce nom : choisissez-en un autre.");
    await rename.getByLabel("Nom du Modèle").fill("Newsletter mensuelle");
    await rename.getByRole("button", { name: "Renommer" }).click();
    await expect(toast(page, "Modèle renommé")).toBeVisible();
    await expect(rename).toHaveCount(0);
    await expect(card(page, "Newsletter mensuelle")).toContainText("Utilisé dans 1 campagne");
    await expect(card(page, "Newsletter type")).toHaveCount(0);

    // Supprimer (confirmation annonçant l'impact) : la Campagne créée depuis le Modèle reste intacte
    const beforeDelete = await campaignSnapshot(email(), usedId);
    await card(page, "Newsletter mensuelle")
      .getByRole("button", { name: "Autres actions sur Newsletter mensuelle" })
      .click();
    await page.getByRole("menuitem", { name: "Supprimer" }).click();
    const confirm = page.getByRole("alertdialog", { name: "Supprimer ce Modèle ?" });
    await expect(confirm).toContainText("Utilisé dans 1 campagne : elle ne sera pas modifiée.");
    await page.screenshot({ path: testInfo.outputPath("modeles-suppression.png"), animations: "disabled" });
    await confirm.getByRole("button", { name: "Supprimer définitivement" }).click();
    await expect(toast(page, "Modèle supprimé")).toBeVisible();
    await expect(card(page, "Newsletter mensuelle")).toHaveCount(0);
    await expect(card(page, "Relance type")).toBeVisible();
    expect(await countTemplates(email())).toBe(1);

    expect(await campaignSnapshot(email(), usedId)).toEqual({ ...beforeDelete, templateId: null });
    await page.goto(`/emails/campagnes/${usedId}`);
    await expect(page.getByLabel("Objet de l'e-mail")).toHaveValue("Bonjour {{prenom}}, les nouvelles de décembre");
    await expect(page.getByLabel("Texte du titre")).toHaveValue("Bonjour à toutes et à tous");
  });

  test("aperçu d'un Modèle du workspace : rien n'est créé à l'ouverture, « Utiliser ce Modèle » crée le brouillon", async ({
    page,
  }, testInfo) => {
    await createSourceCampaign(page);
    await saveAsTemplate(page, "Newsletter type");
    expect(await countCampaigns(email())).toBe(1);

    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/emails/modeles");
    const previewButton = card(page, "Newsletter type").getByRole("button", { name: "Aperçu de Newsletter type" });
    await previewButton.click();
    const dialog = page.getByRole("dialog", { name: "Newsletter type" });
    await expect(page.getByTestId("template-preview-subject")).toContainText("Bonjour Awa, les nouvelles de décembre");
    const desktop = page.frameLocator('iframe[title="Aperçu de Newsletter type sur ordinateur"]');
    await expect(desktop.getByText("Bonjour à toutes et à tous", { exact: true })).toBeVisible();
    await expect(desktop.getByText("BLM Consulting SAS", { exact: false }).first()).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("apercu-modele-ordinateur.png"), animations: "disabled" });

    await dialog.getByRole("radio", { name: "Mobile" }).click();
    await expect(dialog.getByText("Bonjour Awa, les nouvelles de décembre").last()).toBeVisible();
    await expect(
      page
        .frameLocator('iframe[title="Aperçu de Newsletter type sur téléphone"]')
        .getByText("Bonjour à toutes et à tous", { exact: true }),
    ).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("apercu-modele-mobile.png"), animations: "disabled" });

    // Fermer : aucune Campagne de plus, Modèle toujours « Pas encore utilisé », focus rendu au bouton
    await dialog.getByRole("button", { name: "Fermer" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(previewButton).toBeFocused();
    expect(await countCampaigns(email())).toBe(1);
    await page.reload();
    await expect(card(page, "Newsletter type")).toContainText("Pas encore utilisé");

    // « Utiliser ce Modèle » depuis le dialogue : brouillon lié au Modèle
    await card(page, "Newsletter type").getByRole("button", { name: "Aperçu de Newsletter type" }).click();
    await expect(desktop.getByText("Bonjour à toutes et à tous", { exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "Utiliser ce Modèle" }).click();
    await expect(toast(page, "Brouillon créé depuis le Modèle « Newsletter type »")).toBeVisible();
    await expect(page).toHaveURL(/\/emails\/campagnes\/[0-9a-f-]{36}$/);
    const usedId = page.url().match(/campagnes\/([0-9a-f-]{36})/)?.[1] ?? "";
    expect((await campaignSnapshot(email(), usedId))?.templateId).toBeTruthy();
    expect(await countCampaigns(email())).toBe(2);
  });

  test("état vide : aucun Modèle, l'invitation à partir d'une Campagne", async ({ page }) => {
    await page.goto("/emails/modeles");
    await expect(page.getByText("Aucun Modèle pour l'instant")).toBeVisible();
    await expect(page.getByText("Ouvrez une Campagne et choisissez « Enregistrer comme Modèle ».")).toBeVisible();
    await expect(page.getByRole("button", { name: /Nouveau modèle/i })).toHaveCount(0);
    // Le chemin de création est guidé : en-tête et état vide mènent aux Campagnes
    await expect(page.getByRole("link", { name: "Créer depuis une Campagne" })).toHaveAttribute(
      "href",
      "/emails/campagnes",
    );
    await page.getByRole("link", { name: "Ouvrir les Campagnes" }).click();
    await expect(page).toHaveURL(/\/emails\/campagnes$/);
  });

  test("éditeur : utilise et renomme, mais ne voit pas « Supprimer »", async ({ page }) => {
    const sourceId = await createSourceCampaign(page);
    await saveAsTemplate(page, "Modèle de l'admin");
    await setRole(email(), "editor");

    await page.goto(`/emails/campagnes/${sourceId}`);
    await expect(page.getByRole("button", { name: "Enregistrer comme Modèle" })).toBeVisible();
    await page.goto("/emails/modeles");
    const template = card(page, "Modèle de l'admin");
    await expect(template.getByRole("button", { name: "Utiliser le Modèle Modèle de l'admin" })).toBeVisible();
    await template.getByRole("button", { name: "Autres actions sur Modèle de l'admin" }).click();
    await expect(page.getByRole("menuitem", { name: "Renommer" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Supprimer" })).toHaveCount(0);
  });

  test("lecture seule : la liste se consulte sans aucune action", async ({ page }) => {
    const sourceId = await createSourceCampaign(page);
    await saveAsTemplate(page, "Modèle consultable");
    await setRole(email(), "viewer");

    await page.goto("/emails/modeles");
    const template = card(page, "Modèle consultable");
    await expect(template).toContainText("Pas encore utilisé");
    await expect(page.getByRole("button", { name: /^Utiliser le Modèle/ })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /^Autres actions sur/ })).toHaveCount(0);

    // « Aperçu » disponible en lecture seule, sans « Utiliser ce Modèle »
    const previewButton = template.getByRole("button", { name: "Aperçu de Modèle consultable" });
    await previewButton.click();
    const dialog = page.getByRole("dialog", { name: "Modèle consultable" });
    await expect(page.getByTestId("template-preview-subject")).toContainText("Bonjour Awa, les nouvelles de décembre");
    await expect(
      page
        .frameLocator('iframe[title="Aperçu de Modèle consultable sur ordinateur"]')
        .getByText("Bonjour à toutes et à tous", { exact: true }),
    ).toBeVisible();
    await expect(dialog.getByRole("button", { name: /Utiliser/ })).toHaveCount(0);
    await dialog.getByRole("button", { name: "Fermer" }).click();
    await expect(previewButton).toBeFocused();
    expect(await countCampaigns(email())).toBe(1);

    // Ni « Enregistrer comme Modèle » sur la Campagne, ni « Nouvelle campagne »
    await page.goto(`/emails/campagnes/${sourceId}`);
    await expect(page.getByText("Vous consultez cette campagne en lecture seule.").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Enregistrer comme Modèle" })).toHaveCount(0);
    await page.goto("/emails/campagnes");
    await expect(page.getByRole("button", { name: "Nouvelle campagne" })).toHaveCount(0);
    await page.getByRole("button", { name: "Actions sur Newsletter de décembre" }).click();
    await expect(page.getByRole("menuitem", { name: "Ouvrir" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Enregistrer comme Modèle" })).toHaveCount(0);
  });
});
