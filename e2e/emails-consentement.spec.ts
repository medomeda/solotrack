import { test as base, expect } from "@playwright/test";

import { consentStatusOf, resetEmails, setSender, unsubscribeTokenOf } from "./emails-db";
import {
  CONTACTS,
  chooseAllContacts,
  createCampaignDraft,
  email,
  launchFromEnvoi,
  runDispatch,
  seedEmailContacts,
} from "./emails-flow";
import { AUTH_STATE_PATH, resetContacts } from "./helpers";
import { setRole } from "./segmentation-db";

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

test.describe("Consentement attesté", () => {
  test("l'admin atteste en masse ; un désinscrit n'est jamais remis valide", async ({ page }) => {
    await seedEmailContacts();
    await page.goto("/emails");
    await expect(page.getByText("Consentement inconnu").first()).toBeVisible();
    await page.getByRole("link", { name: "Enregistrer un consentement attesté" }).click();
    await expect(page.getByTestId("attest-count")).toContainText("1 contact deviendra valide");
    await expect(page.getByText("J'atteste que ces personnes ont donné leur accord")).toBeVisible();

    const submit = page.getByRole("button", { name: /^Enregistrer le consentement de/ });
    await expect(submit).toBeDisabled();
    await page.getByLabel("Référence de la preuve").fill("Export de l'ancien outil, mars 2026");
    await expect(submit).toBeDisabled();
    await page.getByLabel(/Je certifie/).check();
    await submit.click();
    await expect(page.getByText("Consentement enregistré pour 1 contact.")).toBeVisible();

    expect(await consentStatusOf(email(), CONTACTS.dan)).toBe("granted");
    expect(await consentStatusOf(email(), CONTACTS.eve)).toBe("withdrawn");
  });

  test("l'éditeur n'a pas accès à l'attestation", async ({ page }) => {
    await seedEmailContacts();
    await setRole(email(), "editor");
    await page.goto("/emails/consentement");
    await expect(page.getByText("Réservé aux administrateurs")).toBeVisible();
    await expect(page.getByRole("button", { name: /^Enregistrer le consentement de/ })).toHaveCount(0);
  });
});

test.describe("Paramètres > Expéditeur", () => {
  test("l'admin complète l'Expéditeur et confirme la revue du consentement des quiz", async ({ page }) => {
    await setSender(email(), false);
    await page.goto("/parametres/expediteur");
    await expect(page.getByText("Expéditeur incomplet")).toBeVisible();
    await page.getByLabel("Nom affiché").fill("Medo Coaching");
    await page.getByLabel("Adresse de réponse").fill("medo@example.test");
    await page.getByLabel("Raison sociale").fill("Medo SAS");
    await page.getByLabel("Adresse postale").fill("1 rue de Paris, 75001 Paris");
    await page.getByLabel("Par jour").fill("99999999");
    await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await expect(page.getByText(/Au plus .* par jour/)).toBeVisible();
    await page.getByLabel("Par jour").fill("200");
    await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await expect(page.getByText("Expéditeur complet")).toBeVisible();
    await expect(page.getByLabel(/Mesurer les ouvertures/)).not.toBeChecked();
    await page.getByRole("button", { name: "J'ai revu le texte de consentement de mes quiz" }).click();
    await expect(page.getByText(/Revu le/)).toBeVisible();
  });
});

test.describe("Désinscription publique", () => {
  test("en deux temps : aucun effet au chargement, effet au bouton, exclu des envois suivants", async ({
    page,
    request,
    browser,
  }) => {
    await seedEmailContacts();
    await createCampaignDraft(page, "Première", "Une première édition");
    await chooseAllContacts(page);
    await launchFromEnvoi(page);
    await runDispatch(request);

    const token = await unsubscribeTokenOf(email(), CONTACTS.ada);
    expect(token).not.toBeNull();

    // Visiteur anonyme, sur mobile
    const context = await browser.newContext({ viewport: { width: 360, height: 740 }, locale: "fr-FR" });
    const visitor = await context.newPage();
    await visitor.goto(`/desinscription/${token}`);
    await expect(visitor.getByRole("heading", { name: /Se désinscrire de/ })).toBeVisible();
    await expect(visitor.getByText(/e\*\*\*@/)).toBeVisible();
    expect(await consentStatusOf(email(), CONTACTS.ada)).toBe("granted");
    await visitor.reload();
    expect(await consentStatusOf(email(), CONTACTS.ada)).toBe("granted");
    expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await expect(visitor.getByRole("link")).toHaveCount(0);

    await visitor.getByRole("button", { name: "Me désinscrire" }).click();
    await expect(visitor.getByRole("heading", { name: "Vous êtes désinscrit(e)" })).toBeVisible();
    await expect(visitor.getByRole("button", { name: "Se réabonner" })).toBeVisible();
    expect(await consentStatusOf(email(), CONTACTS.ada)).toBe("withdrawn");
    expect(await visitor.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

    // Lien invalide : message neutre
    await visitor.goto("/desinscription/jeton-invalide");
    await expect(visitor.getByRole("heading", { name: "Ce lien n'est plus valide" })).toBeVisible();
    await context.close();

    // Nouvelle campagne : Ada est maintenant exclue
    await createCampaignDraft(page, "Seconde", "Une seconde édition");
    await chooseAllContacts(page);
    await expect(page.getByTestId("recipient-count")).toHaveText("2 destinataires, 4 exclus");
  });

  test("la vue d'ensemble tient sur 360 px", async ({ browser }) => {
    const context = await browser.newContext({
      storageState: AUTH_STATE_PATH,
      viewport: { width: 360, height: 740 },
      locale: "fr-FR",
    });
    const page = await context.newPage();
    for (const path of ["/emails", "/emails/campagnes", "/parametres/expediteur"]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true);
    }
    await context.close();
  });
});
