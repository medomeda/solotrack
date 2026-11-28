import { type APIRequestContext, expect, test } from "@playwright/test";

import { AUTH_STATE_PATH, readCredentials, resetContacts, uniqueE2EEmail } from "./helpers";
import { seedContacts, setRole } from "./segmentation-db";

test.use({ storageState: AUTH_STATE_PATH });

test.beforeEach(async () => {
  const { email } = readCredentials();
  await resetContacts(email);
  await setRole(email, "admin");
});

test.afterAll(async () => {
  await setRole(readCredentials().email, "admin");
});

async function createByApi(request: APIRequestContext, firstName: string) {
  const response = await request.post("/api/contacts", { data: { email: uniqueE2EEmail("tdb"), firstName } });
  expect(response.status()).toBe(201);
}

const kpi = (page: import("@playwright/test").Page, label: string) =>
  page.locator("dl > div").filter({ has: page.getByText(label, { exact: true }) });

test.describe("Tableau de bord (finitions de Phase 1)", () => {
  test("page d'accueil : « / » mène au tableau de bord, l'entrée de navigation n'est plus un aperçu", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(page).toHaveURL(/\/tableau-de-bord$/);
    await expect(page.getByRole("heading", { level: 1, name: "Tableau de bord" })).toBeVisible();
    const navLink = page.getByRole("link", { name: "Tableau de bord" });
    await expect(navLink).toHaveAttribute("href", "/tableau-de-bord");
    await expect(navLink).not.toContainText("Aperçu");
  });

  test("base vide : message et lien vers les contacts", async ({ page }) => {
    await page.goto("/tableau-de-bord");
    await expect(page.getByText("Votre base de contacts est vide")).toBeVisible();
    await expect(page.getByRole("link", { name: "Aller aux contacts" })).toBeVisible();
  });

  test("chiffres réels, répartition par Étape cliquable vers la Liste filtrée", async ({ page, request }) => {
    await createByApi(request, "Awa");
    await createByApi(request, "Binta");
    await createByApi(request, "Chloé");
    await page.goto("/tableau-de-bord");

    await expect(kpi(page, "Contacts")).toContainText("3");
    await expect(kpi(page, "Nouveaux contacts")).toContainText("3");
    await expect(kpi(page, "Contacts segmentés")).toContainText("0 %");
    await expect(page.getByRole("list", { name: "Derniers contacts créés" }).getByRole("listitem")).toHaveCount(3);

    const stageRow = page.getByRole("list", { name: "Contacts par Étape" }).getByRole("link", { name: /^Nouveau :/ });
    await expect(stageRow).toContainText("3");
    await stageRow.click();
    await expect(page).toHaveURL(/\/contacts\?stage=[0-9a-f-]{36}$/);
    await expect(page.getByRole("heading", { level: 1, name: "Contacts" })).toBeVisible();
  });

  test("raccourci « sans étiquette » : ouvre la Liste filtrée", async ({ page, request }) => {
    await createByApi(request, "Awa");
    await page.goto("/tableau-de-bord");
    await page.getByRole("link", { name: /contacts sans étiquette, à segmenter/ }).click();
    await expect(page).toHaveURL(/\/contacts\?tag=none$/);
  });

  test("en-tête : ni import ni création de contact, même pour l'admin", async ({ page, request }) => {
    await createByApi(request, "Awa");
    await page.goto("/tableau-de-bord");
    await expect(kpi(page, "Contacts")).toContainText("1");
    await expect(page.getByRole("link", { name: "Importer des contacts" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Nouveau contact" })).toHaveCount(0);
  });

  test("période : 30 jours par défaut, préréglage gardé dans l'adresse", async ({ page, request }) => {
    await createByApi(request, "Awa");
    await page.goto("/tableau-de-bord");
    const periods = page.getByRole("radiogroup", { name: "Période" });
    await expect(periods.getByRole("radio", { name: "30 jours" })).toBeChecked();

    await periods.getByRole("radio", { name: "7 jours" }).click();
    await expect(page).toHaveURL(/\/tableau-de-bord\?periode=7j$/);
    await expect(periods.getByRole("radio", { name: "7 jours" })).toBeChecked();
    await expect(
      page.getByRole("list", { name: "Nouveaux contacts par intervalle" }).getByRole("listitem"),
    ).toHaveCount(7);
    await expect(kpi(page, "Nouveaux contacts")).toContainText("1");

    await periods.getByRole("radio", { name: "12 mois" }).click();
    await expect(page).toHaveURL(/periode=12m$/);
    await expect(page.getByText("Par mois", { exact: true })).toBeVisible();
  });

  test("période « Tout » : depuis le premier contact, sans comparaison ; 90 jours n'est plus proposé", async ({
    page,
  }) => {
    const { email } = readCredentials();
    await seedContacts(email, [
      { email: "ancien@example.test", firstName: "Ancien", daysAgo: 400 },
      { email: "recent@example.test", firstName: "Récent", daysAgo: 2 },
    ]);
    await page.goto("/tableau-de-bord");
    const periods = page.getByRole("radiogroup", { name: "Période" });
    await expect(periods.getByRole("radio", { name: "90 jours" })).toHaveCount(0);

    await periods.getByRole("radio", { name: "Tout" }).click();
    await expect(page).toHaveURL(/periode=tout$/);
    await expect(kpi(page, "Nouveaux contacts")).toContainText("2");
    await expect(kpi(page, "Nouveaux contacts")).toContainText(/depuis le \d/);
    await expect(kpi(page, "Nouveaux contacts")).not.toContainText("période précédente");
    await expect(page.getByText("Par mois", { exact: true })).toBeVisible();
  });

  test("période personnalisée : dates appliquées, liste des nouveaux contacts filtrée sur ces dates", async ({
    page,
    request,
  }) => {
    await createByApi(request, "Awa");
    await page.goto("/tableau-de-bord");
    await page.getByRole("button", { name: "Personnalisé" }).click();
    await page.getByLabel("Du", { exact: true }).fill("2026-01-01");
    await page.getByLabel("Au", { exact: true }).fill("2026-01-10");
    await page.getByRole("button", { name: "Appliquer" }).click();
    await expect(page).toHaveURL(/periode=perso&du=2026-01-01&au=2026-01-10$/);
    await expect(page.getByRole("button", { name: "Personnalisé" })).toHaveAttribute("aria-pressed", "true");
    await expect(kpi(page, "Nouveaux contacts")).toContainText("0");
    await expect(page.getByText("Aucun nouveau contact sur cette période.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Voir la liste", exact: true })).toHaveAttribute(
      "href",
      "/contacts?from=2026-01-01&to=2026-01-10",
    );

    // Dates inversées : le bouton reste inactif
    await page.getByRole("button", { name: "Personnalisé" }).click();
    await page.getByLabel("Du", { exact: true }).fill("2026-01-20");
    await expect(page.getByRole("button", { name: "Appliquer" })).toBeDisabled();
  });
});
