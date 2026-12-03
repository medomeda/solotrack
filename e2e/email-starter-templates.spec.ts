// Épic 3.3 Modèles de départ (ADR 008 §19, spec Phase 3 §12 bis.6) : section « Modèles de départ », « Utiliser »,
// garde-fou « emplacement à remplacer » (envoi bloqué, test permis), correction puis envoi simulé ; dialogue
// « Nouvelle campagne » ; lecture seule sans « Utiliser ».
import { test as base, expect, type Page } from "@playwright/test";

import { campaignSnapshot, countCampaigns, countMessages, resetEmails, setSender } from "./emails-db";
import {
  chooseAllContacts,
  createCampaignDraft,
  email,
  launchFromEnvoi,
  runDispatch,
  seedEmailContacts,
  stepTab,
} from "./emails-flow";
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

const STARTER_NAMES = [
  "Newsletter mensuelle",
  "Bienvenue après le quiz",
  "Invitation à un atelier",
  "Relance appel découverte",
  "Annonce d'une offre",
  "Témoignage client",
  "Merci après une séance",
];

const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: text });
const starterCard = (page: Page, name: string) =>
  page.getByTestId("starter-card").filter({ has: page.getByRole("heading", { name, exact: true }) });

const CONTENT_ISSUE =
  "Le contenu contient 2 emplacements à remplacer : [sujet : le quiz, l'atelier, le programme], [Votre prénom].";
const LINK_ISSUE = "Le bouton « Choisir un créneau » pointe vers un lien à remplacer.";

test.describe("Modèles de départ", () => {
  test("utiliser un Modèle de départ : envoi bloqué tant qu'un emplacement reste, test permis, puis envoi simulé", async ({
    page,
    request,
  }, testInfo) => {
    await seedEmailContacts();

    // Emails > Modèles : les 7 Modèles de départ, au-dessus de « Vos Modèles » (vide)
    await page.goto("/emails/modeles");
    await expect(page.getByRole("heading", { name: "Modèles de départ", level: 2 })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Vos Modèles", level: 2 })).toBeVisible();
    await expect(
      page.getByText("Des points de départ rédigés pour vous. Remplacez les passages entre crochets avant d'envoyer."),
    ).toBeVisible();
    await expect(page.getByTestId("starter-card")).toHaveCount(7);
    for (const name of STARTER_NAMES) await expect(starterCard(page, name)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Utiliser le Modèle de départ / })).toHaveCount(7);
    await expect(page.getByText("Aucun Modèle pour l'instant")).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("modeles-de-depart.png"), fullPage: true });

    // « Utiliser » : l'éditeur s'ouvre sur un brouillon copié du Modèle de départ
    const card = starterCard(page, "Relance appel découverte");
    await expect(card).toContainText("Objet : Bonjour {{prenom}}, et si on prenait 30 minutes pour en parler");
    await card.getByRole("button", { name: "Utiliser le Modèle de départ Relance appel découverte" }).click();
    await expect(toast(page, "Brouillon créé depuis le Modèle de départ « Relance appel découverte »")).toBeVisible();
    await expect(page).toHaveURL(/\/emails\/campagnes\/[0-9a-f-]{36}$/);
    const campaignId = page.url().match(/campagnes\/([0-9a-f-]{36})/)?.[1] ?? "";
    await expect(page.getByLabel("Nom de la campagne")).toHaveValue("Relance appel découverte");
    await expect(page.getByLabel("Objet de l'e-mail")).toHaveValue(
      "Bonjour {{prenom}}, et si on prenait 30 minutes pour en parler",
    );
    await expect(page.getByLabel("Texte (Bloc 2, paragraphe 2, fragment 1)")).toHaveValue(
      /\[sujet : le quiz, l'atelier, le programme\]/,
    );
    await expect(page.getByLabel("Texte (Bloc 4, paragraphe 3, fragment 1)")).toHaveValue("[Votre prénom]");
    await expect(page.getByLabel("Adresse du lien")).toHaveValue(
      "https://lien-a-remplacer.invalid/prise-de-rendez-vous",
    );
    await expect(page.getByLabel("Adresse du lien")).toHaveAttribute("aria-invalid", "true");
    await expect(page.getByText("Remplacez ce lien par votre propre adresse")).toBeVisible();
    expect(await campaignSnapshot(email(), campaignId)).toMatchObject({ status: "draft", templateId: null });

    // Étape Envoi : emplacements et lien signalés, « Envoyer » bloqué
    await chooseAllContacts(page);
    await expect(page.getByTestId("recipient-count")).toHaveText("3 destinataires, 3 exclus");
    await stepTab(page, "Envoi").click();
    await expect(page.getByText("2 points à corriger avant l'envoi")).toBeVisible();
    await expect(page.getByText(CONTENT_ISSUE)).toBeVisible();
    await expect(page.getByText(LINK_ISSUE)).toBeVisible();
    await expect(page.getByRole("button", { name: /^Envoyer à / })).toBeDisabled();
    await page.screenshot({ path: testInfo.outputPath("envoi-bloque.png"), fullPage: true });

    // E-mail de test : permis malgré les emplacements (sert à relire)
    await page.getByRole("button", { name: "M'envoyer un test" }).click();
    const testDialog = page.getByRole("dialog");
    await expect(testDialog.getByRole("heading", { name: /E-mail de test \(simulé\)/ })).toBeVisible();
    await expect(page.getByTestId("simulated-subject")).toContainText("[TEST]");
    await expect(
      page.frameLocator('iframe[title="Rendu de l\'e-mail de test"]').getByText("[Votre prénom]"),
    ).toBeVisible();
    await testDialog.getByRole("button", { name: "Fermer" }).click();
    expect(await countMessages(email(), "queued")).toBe(0);

    // Corriger : chaque emplacement et le lien
    await stepTab(page, "Contenu").click();
    await page
      .getByLabel("Texte (Bloc 2, paragraphe 2, fragment 1)")
      .fill("Il y a quelque temps, vous vous êtes intéressé(e) au quiz. Je voulais prendre de vos nouvelles.");
    await page.getByLabel("Texte (Bloc 4, paragraphe 3, fragment 1)").fill("Medo");
    await page.getByLabel("Adresse du lien").fill("https://exemple.fr/rendez-vous");
    await expect(page.getByText("Remplacez ce lien par votre propre adresse")).toHaveCount(0);
    await expect(page.getByLabel("Adresse du lien")).toHaveAttribute("aria-invalid", "false");
    // Enregistrement automatique : la base porte le contenu corrigé
    await expect
      .poll(async () => JSON.stringify((await campaignSnapshot(email(), campaignId))?.content ?? null))
      .not.toMatch(/\.invalid|\[Votre prénom\]|\[sujet/);

    // Plus aucun problème : le lancement aboutit (envoi simulé)
    await stepTab(page, "Envoi").click();
    await expect(page.getByText(/points? à corriger avant l'envoi/)).toHaveCount(0);
    await expect(page.getByText(CONTENT_ISSUE)).toHaveCount(0);
    await expect(page.getByText(LINK_ISSUE)).toHaveCount(0);
    await launchFromEnvoi(page);
    await runDispatch(request);
    await page.reload();
    await expect(page.getByTestId("progress-text")).toContainText("3 envoyés sur 3");
    expect(await campaignSnapshot(email(), campaignId)).toMatchObject({ status: "sent" });
  });

  test("« Nouvelle campagne » : page vierge, Vos Modèles puis Modèles de départ", async ({ page }, testInfo) => {
    // Sans Modèle du workspace : le dialogue s'ouvre quand même et propose les Modèles de départ
    await page.goto("/emails");
    await page.getByRole("button", { name: "Nouvelle campagne" }).first().click();
    const chooser = page.getByRole("dialog", { name: "Nouvelle campagne" });
    await expect(chooser.getByRole("button", { name: "Partir d'une page vierge" })).toBeVisible();
    await expect(chooser.getByRole("heading", { name: "Vos Modèles" })).toHaveCount(0);
    await expect(chooser.getByRole("heading", { name: "Modèles de départ" })).toBeVisible();
    for (const name of STARTER_NAMES) {
      await expect(chooser.getByRole("button", { name: new RegExp(`^${name}`) })).toBeVisible();
    }
    await page.keyboard.press("Escape");
    await expect(chooser).toHaveCount(0);

    // Avec un Modèle du workspace : « Vos Modèles » s'intercale avant « Modèles de départ »
    await createCampaignDraft(page, "Source", "Un objet");
    await page.getByRole("button", { name: "Enregistrer comme Modèle" }).click();
    const save = page.getByRole("dialog", { name: "Enregistrer comme Modèle" });
    await save.getByLabel("Nom du Modèle").fill("Mon Modèle");
    await save.getByRole("button", { name: "Enregistrer le Modèle" }).click();
    await expect(toast(page, "Modèle « Mon Modèle » enregistré")).toBeVisible();

    await page.goto("/emails/campagnes");
    await page.getByRole("button", { name: "Nouvelle campagne" }).first().click();
    await expect(chooser).toBeVisible();
    const headings = chooser.getByRole("heading", { level: 3 });
    await expect(headings).toHaveText(["Vos Modèles", "Modèles de départ"]);
    await expect(chooser.getByRole("button", { name: /^Mon Modèle/ })).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("nouvelle-campagne-depart.png"), animations: "disabled" });

    // Choisir un Modèle de départ ouvre l'éditeur sur un brouillon nommé comme lui
    await chooser.getByRole("button", { name: /^Invitation à un atelier/ }).click();
    await expect(page).toHaveURL(/\/emails\/campagnes\/[0-9a-f-]{36}$/);
    await expect(page.getByLabel("Nom de la campagne")).toHaveValue("Invitation à un atelier");
    await expect(page.getByLabel("Objet de l'e-mail")).toHaveValue("Atelier le [date] – [Titre de l'atelier]");
  });

  test("aperçu d'un Modèle de départ : rien n'est créé à l'ouverture, « Utiliser ce Modèle » crée le brouillon", async ({
    page,
  }, testInfo) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/emails/modeles");
    await expect(page.getByRole("button", { name: /^Aperçu de / })).toHaveCount(7);
    const previewButton = starterCard(page, "Newsletter mensuelle").getByRole("button", {
      name: "Aperçu de Newsletter mensuelle",
    });
    await previewButton.click();

    // Vue « Ordinateur » : objet, titre et prénom d'exemple rendus dans le cadre isolé
    const dialog = page.getByRole("dialog", { name: "Newsletter mensuelle" });
    await expect(dialog.getByText("Aperçu avec un prénom d'exemple.", { exact: false })).toBeVisible();
    await expect(page.getByTestId("template-preview-subject")).toContainText(
      "Les nouvelles de [mois], et un conseil pour vous",
    );
    const desktopFrame = page.locator('iframe[title="Aperçu de Newsletter mensuelle sur ordinateur"]');
    await expect(desktopFrame).toHaveAttribute("sandbox", "");
    const desktop = page.frameLocator('iframe[title="Aperçu de Newsletter mensuelle sur ordinateur"]');
    await expect(desktop.getByText("Les nouvelles de [mois]", { exact: true })).toBeVisible();
    await expect(desktop.getByText(/Bonjour Awa,/).first()).toBeVisible();
    await expect(dialog.getByRole("radio", { name: "Ordinateur" })).toHaveAttribute("aria-checked", "true");
    // Le cadre occupe la hauteur disponible : entre lui et le pied du dialogue, seulement la marge (16 px) et la bordure
    const frameBox = await desktopFrame.boundingBox();
    const footerBox = await dialog.locator('[data-slot="dialog-footer"]').boundingBox();
    expect(frameBox && footerBox ? footerBox.y - (frameBox.y + frameBox.height) : -1).toBeLessThanOrEqual(24);
    await page.screenshot({ path: testInfo.outputPath("apercu-depart-ordinateur.png"), animations: "disabled" });

    // Vue « Mobile »
    await dialog.getByRole("radio", { name: "Mobile" }).click();
    const mobile = page.frameLocator('iframe[title="Aperçu de Newsletter mensuelle sur téléphone"]');
    await expect(mobile.getByText(/Bonjour Awa,/).first()).toBeVisible();
    await page.screenshot({ path: testInfo.outputPath("apercu-depart-mobile.png"), animations: "disabled" });

    // « Fermer » : aucun brouillon, le focus revient au bouton « Aperçu »
    await dialog.getByRole("button", { name: "Fermer" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(previewButton).toBeFocused();
    expect(await countCampaigns(email())).toBe(0);

    // Depuis le dialogue, « Utiliser ce Modèle » crée le brouillon et ouvre l'éditeur
    await previewButton.click();
    await expect(desktop.getByText(/Bonjour Awa,/).first()).toBeVisible();
    await dialog.getByRole("button", { name: "Utiliser ce Modèle" }).click();
    await expect(toast(page, "Brouillon créé depuis le Modèle de départ « Newsletter mensuelle »")).toBeVisible();
    await expect(page).toHaveURL(/\/emails\/campagnes\/[0-9a-f-]{36}$/);
    await expect(page.getByLabel("Nom de la campagne")).toHaveValue("Newsletter mensuelle");
    const campaignId = page.url().match(/campagnes\/([0-9a-f-]{36})/)?.[1] ?? "";
    expect(await campaignSnapshot(email(), campaignId)).toMatchObject({ status: "draft" });
    expect(await countCampaigns(email())).toBe(1);
  });

  test("lecture seule : Modèles de départ visibles, sans « Utiliser »", async ({ page }) => {
    await setRole(email(), "viewer");
    await page.goto("/emails/modeles");
    await expect(page.getByRole("heading", { name: "Modèles de départ", level: 2 })).toBeVisible();
    await expect(page.getByTestId("starter-card")).toHaveCount(7);
    await expect(starterCard(page, "Merci après une séance")).toContainText(
      "Après une séance : remerciement, points clés, action et prochain rendez-vous.",
    );
    await expect(page.getByRole("button", { name: /Utiliser/ })).toHaveCount(0);

    // « Aperçu » reste disponible en lecture seule, sans « Utiliser ce Modèle »
    await expect(page.getByRole("button", { name: /^Aperçu de / })).toHaveCount(7);
    const previewButton = page.getByRole("button", { name: "Aperçu de Merci après une séance" });
    await previewButton.click();
    const dialog = page.getByRole("dialog", { name: "Merci après une séance" });
    await expect(
      page
        .frameLocator('iframe[title="Aperçu de Merci après une séance sur ordinateur"]')
        .getByText(/Bonjour Awa,/)
        .first(),
    ).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Fermer" })).toBeVisible();
    await expect(dialog.getByRole("button", { name: /Utiliser/ })).toHaveCount(0);
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(previewButton).toBeFocused();
    expect(await countCampaigns(email())).toBe(0);
  });
});
