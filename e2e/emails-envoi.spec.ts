// Envoi en mode simulé (aucun réseau) : plafond atteint puis annulation, reprise le lendemain, renvoi des échecs.
// Le plafond du jour est ramené à 1 pour garder des messages en attente ; « le lendemain » = compteur du jour remis à zéro.
import { test as base, expect, type Page } from "@playwright/test";

import {
  countInteractions,
  countMessages,
  distinctSentContacts,
  failQueuedMessages,
  resetEmails,
  setDailyLimit,
  setSender,
  startNewDay,
} from "./emails-db";
import {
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

const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: text });

/** Campagne à 3 destinataires lancée avec un plafond de 1 par jour : un message part, deux attendent. */
async function launchLimited(page: Page, name: string): Promise<string> {
  await seedEmailContacts();
  await setDailyLimit(email(), 1);
  const id = await createCampaignDraft(page, name, "Objet limité");
  await chooseAllContacts(page);
  await launchFromEnvoi(page);
  await expect.poll(() => countMessages(email(), "sent"), { timeout: 20_000 }).toBe(1);
  return id;
}

test.describe("Envoi : plafond, annulation, reprise, échecs", () => {
  test("plafond atteint : le reste attend ; l'annulation retire les messages en attente, rien ne repart", async ({
    page,
    request,
  }) => {
    const id = await launchLimited(page, "Plafond puis annulation");
    await runDispatch(request); // rien de plus ne part : le plafond du jour est atteint
    await page.goto(`/emails/campagnes/${id}`);
    await expect(page.getByTestId("progress-text")).toContainText("1 envoyés sur 3");
    await expect(page.getByText(/Le plafond d'envoi est atteint : 2 messages partiront automatiquement/)).toBeVisible();
    expect(await countMessages(email(), "queued")).toBe(2);

    await page.getByRole("button", { name: "Annuler l'envoi" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Annuler l'envoi" }).click();
    await expect(toast(page, "Envoi annulé : 2 messages retirés de la file")).toBeVisible();
    await expect(page.getByText("Annulée", { exact: true }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Annuler l'envoi" })).toHaveCount(0);

    // Même un nouveau jour : plus rien ne part
    await startNewDay(email());
    await runDispatch(request);
    expect(await countMessages(email(), "sent")).toBe(1);
    expect(await countMessages(email(), "cancelled")).toBe(2);
    expect(await countInteractions(email(), "email_sent")).toBe(1);
  });

  test("reprise le lendemain : le reste part sans doublon, une Activité par contact", async ({ page, request }) => {
    const id = await launchLimited(page, "Reprise du lendemain");
    await startNewDay(email());
    await runDispatch(request);
    await expect.poll(() => countMessages(email(), "sent"), { timeout: 20_000 }).toBe(2);
    await runDispatch(request); // plafond de nouveau atteint : rien de plus
    expect(await countMessages(email(), "sent")).toBe(2);

    await startNewDay(email());
    await runDispatch(request);
    await expect.poll(() => countMessages(email(), "sent"), { timeout: 20_000 }).toBe(3);
    await runDispatch(request); // relance du cron : aucun message servi deux fois
    expect(await countMessages(email(), "sent")).toBe(3);
    expect(await distinctSentContacts(email())).toBe(3);
    expect(await countInteractions(email(), "email_sent")).toBe(3);

    await page.goto(`/emails/campagnes/${id}`);
    await expect(page.getByTestId("progress-text")).toContainText("3 envoyés sur 3");
    await expect(page.getByText("Envoyée", { exact: true }).first()).toBeVisible();
  });

  test("renvoyer les échecs : seuls les échecs repartent, les messages servis ne sont jamais renvoyés", async ({
    page,
    request,
  }) => {
    const id = await launchLimited(page, "Échecs renvoyés");
    expect(await failQueuedMessages(email(), 1)).toBe(1);
    await setDailyLimit(email(), 500);
    await runDispatch(request);
    await expect.poll(() => countMessages(email(), "sent"), { timeout: 20_000 }).toBe(2);

    await page.goto(`/emails/campagnes/${id}`);
    await expect(page.getByTestId("progress-text")).toContainText("2 envoyés sur 3");
    await expect(page.getByTestId("progress-text")).toContainText("1 en échec");
    await page.getByRole("button", { name: "Renvoyer les échecs" }).click();
    await expect(toast(page, "1 échec remis en file d'envoi")).toBeVisible();
    await expect.poll(() => countMessages(email(), "sent"), { timeout: 20_000 }).toBe(3);
    await runDispatch(request);

    expect(await countMessages(email(), "failed")).toBe(0);
    expect(await distinctSentContacts(email())).toBe(3);
    expect(await countInteractions(email(), "email_sent")).toBe(3);
    await page.reload();
    await expect(page.getByTestId("progress-text")).toContainText("3 envoyés sur 3");
    await expect(page.getByRole("button", { name: "Renvoyer les échecs" })).toHaveCount(0);
  });
});
