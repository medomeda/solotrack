import { expect, test } from "@playwright/test";

import { resetEmails, setSender } from "./emails-db";
import { email } from "./emails-flow";
import { AUTH_STATE_PATH } from "./helpers";

test.use({ storageState: AUTH_STATE_PATH });

test.beforeEach(async () => {
  await resetEmails(email());
  await setSender(email(), true);
});
test.afterEach(async () => {
  await resetEmails(email());
});

/** Onglets du module Emails (Journal du 2026-12-04) : chaque onglet mène à sa section et la signale. */
const TABS = [
  { label: "Vue d'ensemble", url: /\/emails$/, heading: "Emails" },
  { label: "Séquences", url: /\/emails\/sequences$/, heading: "Séquences" },
  { label: "Campagnes", url: /\/emails\/campagnes$/, heading: "Campagnes" },
  { label: "Modèles", url: /\/emails\/modeles$/, heading: "Modèles" },
  { label: "Consentement", url: /\/emails\/consentement$/, heading: "Consentement attesté" },
] as const;

test.describe("Navigation par onglets du module Emails", () => {
  test("chaque onglet mène à sa section, porte aria-current et aucune page principale n'a de retour « Emails »", async ({
    page,
  }) => {
    await page.goto("/emails");
    for (const tab of TABS) {
      const tabs = page.getByRole("navigation", { name: "Emails" });
      await tabs.getByRole("link", { name: tab.label, exact: true }).click();
      await expect(page).toHaveURL(tab.url);
      await expect(page.getByRole("heading", { name: tab.heading, level: 1 })).toBeVisible();
      const current = page
        .getByRole("navigation", { name: "Emails" })
        .getByRole("link", { name: tab.label, exact: true });
      await expect(current).toHaveAttribute("aria-current", "page");
      await expect(page.getByRole("navigation", { name: "Emails" }).locator('[aria-current="page"]')).toHaveCount(1);
      // Les onglets remplacent les anciens retours « ← Emails » et boutons de navigation en en-tête
      await expect(page.getByRole("main").getByRole("link", { name: "Emails", exact: true })).toHaveCount(0);
    }
  });

  test("mobile : les onglets défilent sans faire déborder la page", async ({ browser }) => {
    const context = await browser.newContext({
      storageState: AUTH_STATE_PATH,
      viewport: { width: 375, height: 740 },
      locale: "fr-FR",
    });
    const page = await context.newPage();
    for (const path of [
      "/emails",
      "/emails/sequences",
      "/emails/campagnes",
      "/emails/modeles",
      "/emails/consentement",
    ]) {
      await page.goto(path);
      await expect(page.getByRole("navigation", { name: "Emails" })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), path).toBe(true);
    }
    await context.close();
  });
});
