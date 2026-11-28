import { expect, test } from "@playwright/test";

import { AUTH_STATE_PATH, E2E_PASSWORD, readCredentials, uniqueE2EEmail } from "./helpers";

const SIGNED_OUT = { cookies: [], origins: [] };
// Alerte du formulaire (le rôle « alert » est aussi porté par l annonceur de routes de Next.js).
const FORM_ALERT = '[data-slot="alert"]';

test.describe("Protection des routes (visiteur non connecté)", () => {
  test.use({ storageState: SIGNED_OUT });

  test("un visiteur qui ouvre /contacts est redirigé vers /connexion", async ({ page }) => {
    await page.goto("/contacts");
    await expect(page).toHaveURL(/\/connexion$/);
    await expect(page.getByRole("heading", { name: "Connexion à votre compte" })).toBeVisible();
  });

  test("un mauvais mot de passe affiche un message unique et générique", async ({ page }) => {
    const { email } = readCredentials();
    await page.goto("/connexion");
    await page.getByLabel("Adresse e-mail").fill(email);
    await page.getByLabel("Mot de passe").fill("Un-mauvais-mot-de-passe-1");
    await page.getByRole("button", { name: "Se connecter" }).click();

    await expect(page.locator(FORM_ALERT)).toHaveText("E-mail ou mot de passe incorrect.");
    await expect(page).toHaveURL(/\/connexion$/);
  });

  test("un e-mail inconnu affiche le même message qu'un mauvais mot de passe", async ({ page }) => {
    await page.goto("/connexion");
    await page.getByLabel("Adresse e-mail").fill(uniqueE2EEmail("inconnu"));
    await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
    await page.getByRole("button", { name: "Se connecter" }).click();

    await expect(page.locator(FORM_ALERT)).toHaveText("E-mail ou mot de passe incorrect.");
  });

  test("inscription, déconnexion, reconnexion puis accès à /contacts", async ({ page }) => {
    const email = uniqueE2EEmail("parcours");

    // Inscription
    await page.goto("/inscription");
    await page.getByLabel("Nom", { exact: true }).fill("Coach E2E");
    await page.getByLabel("Adresse e-mail").fill(email);
    await page.getByLabel("Mot de passe", { exact: true }).fill(E2E_PASSWORD);
    await page.getByLabel("Confirmer le mot de passe").fill(E2E_PASSWORD);
    await page.getByRole("button", { name: "Créer mon compte" }).click();
    await expect(page).toHaveURL(/\/tableau-de-bord$/);
    await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();

    // Déconnexion (menu utilisateur de la sidebar)
    await page.getByRole("button", { name: new RegExp(email) }).click();
    await page.getByRole("menuitem", { name: "Se déconnecter" }).click();
    await expect(page).toHaveURL(/\/connexion$/);

    // La session est détruite : /contacts renvoie vers la connexion
    await page.goto("/contacts");
    await expect(page).toHaveURL(/\/connexion$/);

    // Reconnexion
    await page.getByLabel("Adresse e-mail").fill(email);
    await page.getByLabel("Mot de passe").fill(E2E_PASSWORD);
    await page.getByRole("button", { name: "Se connecter" }).click();
    await expect(page).toHaveURL(/\/tableau-de-bord$/);
    await expect(page.getByRole("heading", { name: "Tableau de bord" })).toBeVisible();
  });
});

test.describe("Utilisateur connecté (état partagé de global-setup)", () => {
  test.use({ storageState: AUTH_STATE_PATH });

  test("accède à /contacts sans être redirigé", async ({ page }) => {
    await page.goto("/contacts");
    await expect(page).toHaveURL(/\/contacts$/);
    await expect(page.getByRole("heading", { name: "Contacts" })).toBeVisible();
  });

  test("est renvoyé vers le tableau de bord s'il ouvre /connexion", async ({ page }) => {
    await page.goto("/connexion");
    await expect(page).toHaveURL(/\/tableau-de-bord$/);
  });
});
