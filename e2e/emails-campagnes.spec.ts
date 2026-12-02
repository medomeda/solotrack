import { test as base, expect, type Page } from "@playwright/test";

import { countInteractions, countMessages, resetEmails, setSender } from "./emails-db";
import {
  CONTACTS,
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

const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: text });

test.describe("Campagnes", () => {
  test("un Expéditeur incomplet bloque le test et le lancement", async ({ page }) => {
    await setSender(email(), false);
    await seedEmailContacts();
    await createCampaignDraft(page, "Bloquée", "Un objet");
    await expect(page.getByRole("button", { name: "M'envoyer un test" })).toBeDisabled();
    await chooseAllContacts(page);
    await stepTab(page, "Envoi").click();
    await expect(page.getByText("L'Expéditeur est incomplet", { exact: false }).first()).toBeVisible();
    await expect(page.getByLabel(/Je confirme l'envoi/)).toBeDisabled();
    await expect(page.getByRole("button", { name: /^Envoyer à / })).toBeDisabled();
    await page.getByRole("link", { name: /Ouvrir Paramètres > Expéditeur/ }).click();
    await expect(page).toHaveURL(/\/parametres\/expediteur/);
    expect(await countMessages(email())).toBe(0);
  });

  test("rédiger, prévisualiser, tester, confirmer avec exclus, lancer et suivre", async ({ page, request }) => {
    await seedEmailContacts();
    await createCampaignDraft(page, "Newsletter de décembre", "Nos nouvelles, {{prenom}}");

    // Bloc texte avec bouton et prénom
    await page.getByRole("button", { name: "Texte", exact: true }).click();
    await page.getByLabel("Texte (Bloc 2, paragraphe 1, fragment 1)").fill("Merci de nous lire, ");
    await page.getByRole("button", { name: "Insérer le prénom" }).last().click();
    await page.getByRole("button", { name: "Bouton", exact: true }).click();
    await page.getByLabel("Libellé du bouton").fill("Voir l'offre");
    await page.getByLabel("Adresse du lien").last().fill("pas un lien");
    await expect(page.getByText("Lien invalide")).toBeVisible();
    await page.getByLabel("Adresse du lien").last().fill("https://exemple.fr/offre");
    await expect(page.getByText("Lien invalide")).toHaveCount(0);

    // Réordonner par flèches
    await page.getByRole("button", { name: /^Monter le bloc 3/ }).click();
    await expect(page.getByRole("button", { name: /^Monter le bloc 2 \(Bouton\)/ })).toBeVisible();

    // Aperçu ordinateur puis téléphone, pied de page légal visible
    const desktop = page.frameLocator('iframe[title="Aperçu de l\'e-mail sur ordinateur"]');
    await expect(desktop.getByText("Bonjour à toutes et à tous")).toBeVisible({ timeout: 15_000 });
    await expect(desktop.getByText("BLM Consulting SAS")).toBeVisible();
    await page.getByRole("radio", { name: "Mobile" }).click();
    const phone = page.frameLocator('iframe[title="Aperçu de l\'e-mail sur téléphone"]');
    await expect(phone.getByText("Bonjour à toutes et à tous")).toBeVisible();
    await expect(page.locator("iframe[sandbox='']").first()).toBeVisible();

    // E-mail de test simulé : rendu visible, aucun effet sur les fiches
    await page.getByRole("button", { name: "M'envoyer un test" }).click();
    await expect(page.getByRole("dialog").getByRole("heading", { name: /E-mail de test \(simulé\)/ })).toBeVisible();
    await expect(page.getByTestId("simulated-subject")).toContainText("[TEST]");
    const testFrame = page.frameLocator('iframe[title="Rendu de l\'e-mail de test"]');
    await expect(testFrame.getByText("BLM Consulting SAS")).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Fermer" }).click();
    expect(await countInteractions(email(), "email_sent")).toBe(0);

    // Ciblage : tous les éligibles, avec le décompte en direct
    await chooseAllContacts(page);
    await expect(page.getByTestId("recipient-count")).toHaveText("3 destinataires, 3 exclus");
    await expect(page.getByText("Consentement inconnu").first()).toBeVisible();

    // Confirmation : exclus listés par motif, récapitulatif de l'Expéditeur et de l'objet
    await stepTab(page, "Envoi").click();
    await expect(page.getByTestId("recap-sender")).toContainText("BLM Consulting");
    await expect(page.getByTestId("recap-subject")).toContainText("Nos nouvelles");
    const excluded = page.getByRole("table", { name: "Contacts exclus de l'envoi" });
    await expect(excluded.getByRole("row")).toHaveCount(4);
    await expect(excluded).toContainText("Désinscrit");
    await expect(excluded).toContainText("Adresse injoignable");
    await expect(page.getByRole("button", { name: /^Envoyer à / })).toBeDisabled();

    await launchFromEnvoi(page);
    await runDispatch(request);
    await page.reload();
    await expect(page.getByTestId("progress-text")).toContainText("3 envoyés sur 3");
    await expect(page.getByText("Simulé", { exact: true })).toBeVisible();
    await expect(page.getByText("Envoyée", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Voir le message" }).first()).toBeVisible();

    expect(await countMessages(email(), "excluded")).toBe(3);
    expect(await countInteractions(email(), "email_sent")).toBe(3);

    // Voir le message simulé
    await page.getByRole("button", { name: "Voir le message" }).first().click();
    await expect(page.getByRole("dialog").getByText("Message simulé").first()).toBeVisible();
    await page.getByRole("dialog").getByRole("button", { name: "Fermer" }).click();

    // Dupliquer : brouillon sans destinataires figés
    await page.getByRole("button", { name: "Dupliquer" }).click();
    await expect(page).toHaveURL(/\/emails\/campagnes\/[0-9a-f-]{36}$/);
    await expect(page.getByLabel("Objet de l'e-mail")).toHaveValue("Nos nouvelles, {{prenom}}");
    await expect(page.getByText("Brouillon", { exact: true }).first()).toBeVisible();

    // Liste filtrable par statut
    await page.goto("/emails/campagnes?statut=sent");
    await expect(page.getByRole("link", { name: "Newsletter de décembre" })).toBeVisible();
    await page.goto("/emails/campagnes?statut=draft");
    await expect(page.getByRole("link", { name: /Newsletter de décembre/ })).toBeVisible();
  });

  test("un éditeur rédige mais ne peut pas lancer l'envoi", async ({ page }) => {
    await seedEmailContacts();
    await setRole(email(), "editor");
    await createCampaignDraft(page, "Brouillon éditeur", "Objet");
    await chooseAllContacts(page);
    await stepTab(page, "Envoi").click();
    await expect(page.getByText("Seul un administrateur peut lancer l'envoi")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Envoyer à / })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "M'envoyer un test" })).toBeEnabled();
  });

  test("la lecture seule consulte sans modifier", async ({ page }) => {
    const id = await createCampaignDraft(page, "Lisible", "Objet lisible");
    await setRole(email(), "viewer");
    await page.goto(`/emails/campagnes/${id}`);
    await expect(page.getByText("Vous consultez cette campagne en lecture seule.").first()).toBeVisible();
    await expect(page.getByLabel("Nom de la campagne")).toBeDisabled();
    await expect(page.getByRole("button", { name: "M'envoyer un test" })).toHaveCount(0);
    await page.goto("/emails/campagnes");
    await expect(page.getByRole("button", { name: "Nouvelle campagne" })).toHaveCount(0);
  });

  test("l'action groupée « Envoyer une campagne » crée un brouillon à liste fixe", async ({ page }) => {
    await seedEmailContacts();
    await page.goto("/contacts");
    await page.getByRole("checkbox", { name: "Sélectionner tous les contacts de la page", exact: true }).click();
    await page.getByRole("button", { name: "Envoyer une campagne" }).click();
    await expect(page).toHaveURL(/\/emails\/campagnes\/[0-9a-f-]{36}\?etape=destinataires/);
    await expect(page.getByRole("heading", { name: "6 contacts sélectionnés" })).toBeVisible();
    await expect(page.getByTestId("recipient-count")).toHaveText("3 destinataires, 3 exclus");
    // Retrait d'un contact de la liste fixe
    await page
      .getByRole("button", { name: /^Retirer .* de la sélection$/ })
      .first()
      .click();
    await expect(page.getByRole("heading", { name: "5 contacts sélectionnés" })).toBeVisible();
    expect(await countMessages(email())).toBe(0);
  });

  test("« Ajouter à une campagne » depuis la fiche n'envoie rien", async ({ page }) => {
    await seedEmailContacts();
    await page.goto("/contacts");
    await page.getByRole("link", { name: "Ada Lovelace" }).click();
    await expect(page.getByRole("heading", { name: "Consentement" })).toBeVisible();
    await expect(page.getByText("Test E2E")).toBeVisible();
    await expect(page.getByRole("button", { name: /Envoyer|Écrire/ })).toHaveCount(0);
    await page.getByRole("button", { name: "Plus d'actions" }).click();
    await page.getByRole("menuitem", { name: "Ajouter à une campagne" }).click();
    await page.getByRole("button", { name: "Nouveau brouillon" }).click();
    await expect(toast(page, "Rien n'a été envoyé")).toBeVisible();
    await expect(page.getByRole("link", { name: "Ouvrir la campagne" })).toBeVisible();
    expect(await countMessages(email())).toBe(0);
  });

  test("le filtre « Consentement » de la Liste isole un état", async ({ page }) => {
    await seedEmailContacts();
    await page.goto("/contacts?consent=unknown");
    await expect(page.locator("tbody tr")).toHaveCount(1);
    await expect(page.getByRole("link", { name: "Dan Inconnu" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Consentement · 1" })).toBeVisible();
  });
});
