import { test as base, expect } from "@playwright/test";

import { resetEmails, seedEngagement, setSender } from "./emails-db";
import { CONTACTS, email, seedEmailContacts } from "./emails-flow";
import { AUTH_STATE_PATH, resetContacts } from "./helpers";
import { setRole } from "./segmentation-db";

const test = base;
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
test.afterAll(cleanUp);

test.describe("Statistiques d'engagement (Phase 3, épic 3.4)", () => {
  test("état vide pédagogique, puis chiffres exacts en lecture seule", async ({ page }) => {
    await page.goto("/emails");
    await expect(page.getByText("Aucune campagne pour le moment")).toBeVisible();
    await expect(page.getByText("Douze dernières semaines")).toBeVisible();
    // Dénominateur nul : « — », jamais 0 % ni NaN
    await expect(page.getByText("— des délivrés").first()).toBeVisible();

    await seedEmailContacts();
    const campaignId = await seedEngagement(email(), "Newsletter de décembre", [
      { contactEmail: CONTACTS.ada, clicks: ["https://exemple.test/offre?x=1", "https://exemple.test/offre?x=1"] },
      { contactEmail: CONTACTS.bob, clicks: ["https://exemple.test/offre?x=1", "https://exemple.test/blog"] },
      { contactEmail: CONTACTS.cleo, unsubscribed: true },
      { contactEmail: CONTACTS.dan, delivered: false },
    ]);
    await setRole(email(), "viewer");

    await page.goto("/emails");
    const strip = page.locator("dl").first();
    await expect(strip.getByText("Envoyés", { exact: true })).toBeVisible();
    await expect(strip.getByText("66,7 % des délivrés · indicatif")).toBeVisible();
    await expect(strip.getByText("33,3 % des délivrés")).toBeVisible();
    const row = page.getByTestId("period-campaigns").getByRole("row", { name: /Newsletter de décembre/ });
    await expect(row).toContainText("3");
    await expect(page.getByText("Ouvertures")).toHaveCount(0);

    await page.goto(`/emails/campagnes/${campaignId}`);
    const stats = page.getByTestId("campaign-stats");
    await expect(stats.getByText("66,7 % des délivrés · 4 au total · indicatif")).toBeVisible();
    await expect(stats.getByText("exemple.test/offre")).toBeVisible();
    await expect(stats.getByText("2 destinataires").first()).toBeVisible();
    await expect(page.getByText("Ouvertures")).toHaveCount(0);
  });
});
