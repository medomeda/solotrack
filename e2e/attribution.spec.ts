import { test as base, expect, type Page } from "@playwright/test";

import { AUTH_STATE_PATH, readCredentials, resetContacts } from "./helpers";
import { resetCatalog, seedContacts, setRole } from "./segmentation-db";
import { countSegments, insertSegment } from "./segments-db";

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

const email = () => readCredentials().email;

test.beforeEach(async () => {
  await resetContacts(email());
  await resetCatalog(email());
});
test.afterEach(async () => {
  await resetContacts(email());
  await resetCatalog(email());
});

const row = (page: Page, channel: string) => page.getByTestId(`attribution-row-${channel}`);
const rows = (page: Page) => page.locator("tbody tr");

/** 3 Instagram (dont 1 client), 2 WhatsApp déclarés, 1 Facebook ancien (45 j), 2 sans canal (import). */
async function seedChannels() {
  await seedContacts(email(), [
    { email: "i1@example.test", firstName: "Ines", lastName: "Un", channel: "instagram", campaign: "lancement-juin" },
    { email: "i2@example.test", firstName: "Ilan", lastName: "Deux", channel: "instagram", type: "client" },
    { email: "i3@example.test", firstName: "Iris", lastName: "Trois", channel: "instagram" },
    { email: "w1@example.test", firstName: "Wafa", lastName: "Un", channel: "whatsapp", isDeclared: true },
    { email: "w2@example.test", firstName: "Wael", lastName: "Deux", channel: "whatsapp", isDeclared: true },
    { email: "f1@example.test", firstName: "Fanny", lastName: "Ancienne", channel: "facebook", daysAgo: 45 },
    { email: "n1@example.test", firstName: "Nora", lastName: "Import", source: "Import CSV" },
    { email: "n2@example.test", firstName: "Nils", lastName: "Import", source: "Import CSV" },
  ]);
}

async function toggleFacet(page: Page, facet: string, option: string) {
  await page.getByRole("button", { name: new RegExp(`^${facet}( · \\d+)?$`) }).click();
  await page.getByRole("checkbox", { name: option, exact: true }).click();
  await page.keyboard.press("Escape");
}

test.describe("Attribution", () => {
  test("base vide : état vide pédagogique, sélecteur de période conservé", async ({ page }) => {
    await page.goto("/attribution");
    await expect(page.getByRole("heading", { name: "Attribution", level: 1 })).toBeVisible();
    await expect(page.getByTestId("attribution-empty")).toContainText("Aucun passage sur cette période");
    await expect(page.getByRole("radiogroup", { name: "Période" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Ouvrir les quiz" })).toBeVisible();
    // Navigation : entrée réelle, sans badge « aperçu »
    await expect(page.getByRole("link", { name: /^Attribution/ }).first()).toHaveAttribute("href", "/attribution");
  });

  test("tableau, total, Non attribué et périodes", async ({ page }) => {
    await seedChannels();
    await page.goto("/attribution");

    // 30 jours par défaut : 7 contacts créés (Facebook à 45 j exclu)
    await expect(row(page, "total")).toContainText("7");
    await expect(row(page, "instagram")).toContainText("Instagram");
    await expect(row(page, "instagram")).toContainText("3");
    // 1 client sur 3 nouveaux contacts
    await expect(row(page, "instagram")).toContainText("33,3 %");
    await expect(row(page, "whatsapp")).toContainText("0 %");
    await expect(row(page, "none")).toContainText("Non attribué");
    await expect(row(page, "none")).toContainText("2");
    await expect(row(page, "facebook")).toHaveCount(0);
    // « Non attribué » en dernière ligne de données
    await expect(page.locator("tbody tr").last()).toHaveAttribute("data-testid", "attribution-row-none");
    await expect(row(page, "total")).toContainText("14,3 %");

    // Tout : le contact Facebook ancien apparaît
    await page.getByRole("radio", { name: "Tout" }).click();
    await expect(page).toHaveURL(/periode=tout/);
    await expect(row(page, "facebook")).toBeVisible();
    await expect(row(page, "total")).toContainText("8");

    // 7 jours : mêmes contacts récents qu'à 30 jours
    await page.getByRole("radio", { name: "7 jours" }).click();
    await expect(page).toHaveURL(/periode=7j/);
    await expect(row(page, "facebook")).toHaveCount(0);
    await expect(row(page, "total")).toContainText("7");

    // Personnalisée : une fenêtre passée sans aucun contact -> état vide
    await page.getByRole("button", { name: "Personnalisé" }).click();
    await page.getByLabel("Du", { exact: true }).fill("2020-01-01");
    await page.getByLabel("Au", { exact: true }).fill("2020-01-31");
    await page.getByRole("button", { name: "Appliquer" }).click();
    await expect(page).toHaveURL(/periode=perso/);
    await expect(page.getByTestId("attribution-empty")).toBeVisible();
  });

  test("« Voir les contacts » ouvre la Liste filtrée au même compte", async ({ page }) => {
    await seedChannels();
    await page.goto("/attribution");

    await page.getByRole("link", { name: "Voir les contacts : Instagram" }).click();
    await expect(page).toHaveURL(/\/contacts\?channel=instagram&from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}/);
    await expect(rows(page)).toHaveCount(3);
    await expect(page.getByRole("button", { name: "Canal · 1" })).toBeVisible();

    await page.goto("/attribution");
    await page.getByRole("link", { name: "Voir les contacts : Non attribué" }).click();
    await expect(page).toHaveURL(/channel=none/);
    await expect(rows(page)).toHaveCount(2);
  });

  test("filtre Canal de la Liste : multi-sélection, Non attribué, enregistrement en Segment", async ({ page }) => {
    await seedChannels();
    await page.goto("/contacts");
    await expect(rows(page)).toHaveCount(8);

    await toggleFacet(page, "Canal", "WhatsApp");
    await expect(page).toHaveURL(/channel=whatsapp/);
    await expect(rows(page)).toHaveCount(2);

    await toggleFacet(page, "Canal", "Non attribué");
    await expect(rows(page)).toHaveCount(4);

    await page.getByRole("button", { name: "Enregistrer comme Segment" }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("Nom du Segment").fill("WhatsApp et hors capture");
    await dialog.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(await countSegments(email())).toBe(1);

    await page.goto("/segments");
    await expect(
      page.getByText("Canal : Non attribué, WhatsApp").or(page.getByText("Canal : WhatsApp, Non attribué")),
    ).toBeVisible();
  });

  test("Segment enregistré avec un canal : résumé lisible", async ({ page }) => {
    await insertSegment(email(), "Instagram", { channels: ["instagram"] });
    await page.goto("/segments");
    await expect(page.getByText("Canal : Instagram")).toBeVisible();
  });

  test("fiche contact : ligne « Canal », « Non attribué » avec aide", async ({ page }) => {
    await seedChannels();
    await page.goto("/contacts?q=Ines");
    await page.getByRole("link", { name: /Ines Un/ }).click();
    await expect(page.getByText("Instagram · campagne lancement-juin")).toBeVisible();

    await page.goto("/contacts?q=Wafa");
    await page.getByRole("link", { name: /Wafa Un/ }).click();
    await expect(page.getByText("WhatsApp (déclaré)")).toBeVisible();

    await page.goto("/contacts?q=Nora");
    await page.getByRole("link", { name: /Nora Import/ }).click();
    await expect(page.getByText("Non attribué", { exact: true })).toBeVisible();
    await expect(page.getByText(/arrivé avant le suivi des canaux/)).toBeVisible();
  });

  test("lecture seule : un viewer lit la page, le tableau et la fiche", async ({ page }) => {
    await seedChannels();
    await setRole(email(), "viewer");
    await page.goto("/attribution");
    await expect(row(page, "instagram")).toBeVisible();
    await expect(row(page, "total")).toContainText("7");
    await page.getByRole("link", { name: "Voir les contacts : Instagram" }).click();
    await expect(rows(page)).toHaveCount(3);
    // Pas d'enregistrement en Segment pour un non-administrateur
    await expect(page.getByRole("button", { name: "Enregistrer comme Segment" })).toHaveCount(0);
  });

  test("mobile 375 px : pas de débordement horizontal de la page", async ({ page }) => {
    await seedChannels();
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/attribution");
    await expect(row(page, "instagram")).toBeVisible();
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
