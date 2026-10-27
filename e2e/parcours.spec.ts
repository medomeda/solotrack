import { type APIRequestContext, test as base, expect, type Page } from "@playwright/test";

import { AUTH_STATE_PATH, readCredentials, resetContacts, uniqueE2EEmail } from "./helpers";

// Aucun dialogue natif (confirm, alert, prompt) ne doit jamais s'ouvrir.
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

test.beforeEach(async () => {
  await resetContacts(readCredentials().email);
});

/** Crée un contact par l'API (étape par défaut : la première du parcours) et renvoie son identifiant. */
async function createByApi(
  request: APIRequestContext,
  data: { firstName?: string; lastName?: string } = {},
): Promise<{ id: string; email: string; name: string }> {
  const email = uniqueE2EEmail("k");
  const response = await request.post("/api/contacts", { data: { ...data, email } });
  expect(response.status()).toBe(201);
  const body = (await response.json()) as { data: { id: string } };
  return { id: body.data.id, email, name: [data.firstName, data.lastName].filter(Boolean).join(" ") || email };
}

/** Noms des étapes dans l'écran de configuration, dans l'ordre affiché. */
async function stageNames(page: Page): Promise<string[]> {
  return page
    .locator('input[id^="stage-name-"]')
    .evaluateAll((elements) => elements.map((element) => (element as HTMLInputElement).value));
}

test.describe("Parcours commercial : colonnes et cartes", () => {
  test("colonnes dans l'ordre configuré, compteurs, carte et état vide", async ({ page, request }) => {
    await createByApi(request, { firstName: "Awa", lastName: "Diallo" });
    await createByApi(request, { firstName: "Moussa", lastName: "Traoré" });

    await page.goto("/parcours");
    await expect(page.getByRole("heading", { level: 1, name: "Parcours commercial" })).toBeVisible();

    const regions = page.getByRole("main").getByRole("region");
    await expect(regions).toHaveCount(5);
    await expect(regions.nth(0)).toHaveAccessibleName("Étape Nouveau");
    await expect(regions.nth(1)).toHaveAccessibleName("Étape Contacté");
    await expect(regions.nth(4)).toHaveAccessibleName("Étape Élève actif");

    const nouveau = page.getByRole("region", { name: "Étape Nouveau" });
    await expect(nouveau.getByText("2", { exact: true })).toBeVisible();
    await expect(nouveau.getByRole("link", { name: "Awa Diallo" })).toBeVisible();
    await expect(nouveau.getByRole("link", { name: "Moussa Traoré" })).toBeVisible();

    const contacte = page.getByRole("region", { name: "Étape Contacté" });
    await expect(contacte.getByText("Aucun contact à cette étape")).toBeVisible();
  });

  test("création manuelle : origine « Saisie manuelle » visible sur la carte", async ({ page }) => {
    const email = uniqueE2EEmail("origine");
    await page.goto("/parcours");
    await page.getByRole("button", { name: "Nouveau contact" }).click();
    const dialog = page.getByRole("dialog", { name: "Nouveau contact" });
    await dialog.getByLabel("E-mail").fill(email);
    await dialog.getByLabel("Prénom").fill("Fatou");
    await dialog.getByRole("button", { name: "Créer le contact" }).click();
    await expect(page).toHaveURL(/\/contacts\/[0-9a-f-]{36}$/);

    await page.goto("/parcours");
    const card = page.getByRole("region", { name: "Étape Nouveau" }).getByRole("listitem").filter({ hasText: "Fatou" });
    await expect(card.getByText("Saisie manuelle")).toBeVisible();
  });
});

test.describe("Parcours commercial : changer d'étape", () => {
  test("glisser-déposer : la carte change de colonne et l'étape persiste sur la fiche (K-05)", async ({
    page,
    request,
  }) => {
    const contact = await createByApi(request, { firstName: "Awa", lastName: "Glisser" });
    await page.goto("/parcours");

    const source = page.getByRole("region", { name: "Étape Nouveau" });
    const target = page.getByRole("region", { name: "Étape Contacté" });
    const handle = source.getByRole("button", { name: "Déplacer Awa Glisser" });
    const handleBox = await handle.boundingBox();
    const targetBox = await target.boundingBox();
    if (!handleBox || !targetBox) throw new Error("Carte ou colonne introuvable");

    await page.mouse.move(handleBox.x + handleBox.width / 2, handleBox.y + handleBox.height / 2);
    await page.mouse.down();
    await page.mouse.move(targetBox.x + targetBox.width / 2, targetBox.y + 80, { steps: 20 });
    await page.mouse.up();

    await expect(page.getByText("Déplacé vers Contacté")).toBeVisible();
    await expect(target.getByRole("link", { name: "Awa Glisser" })).toBeVisible();
    await expect(source.getByRole("link", { name: "Awa Glisser" })).toHaveCount(0);

    await page.reload();
    await expect(
      page.getByRole("region", { name: "Étape Contacté" }).getByRole("link", { name: "Awa Glisser" }),
    ).toBeVisible();

    await page.goto(`/contacts/${contact.id}`);
    await expect(page.getByLabel("Étape", { exact: true })).toHaveText("Contacté");
  });

  test("alternative sans souris : menu « Changer l'étape » au clavier (K-21)", async ({ page, request }) => {
    const contact = await createByApi(request, { firstName: "Awa", lastName: "Clavier" });
    await page.goto("/parcours");

    const trigger = page.getByRole("button", { name: "Changer l'étape de Awa Clavier" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("menuitem", { name: "Qualifié" }).click();

    await expect(page.getByText("Déplacé vers Qualifié")).toBeVisible();
    await expect(
      page.getByRole("region", { name: "Étape Qualifié" }).getByRole("link", { name: "Awa Clavier" }),
    ).toBeVisible();

    await page.goto(`/contacts/${contact.id}`);
    await expect(page.getByLabel("Étape", { exact: true })).toHaveText("Qualifié");
  });
});

test.describe("Paramètres : gestion des étapes", () => {
  test("créer, renommer, réordonner puis supprimer une étape vide (K-13, K-14, K-16)", async ({ page }) => {
    const suffix = Date.now().toString(36);
    const createdName = `Étape E2E ${suffix}`;
    const renamedName = `Étape E2E renommée ${suffix}`;

    await page.goto("/parametres/etapes");
    await expect(page.getByRole("heading", { level: 1, name: "Étapes" })).toBeVisible();
    await expect.poll(() => stageNames(page)).toHaveLength(5);

    await page.getByLabel("Nom de l'étape", { exact: true }).fill(createdName);
    await page.getByRole("button", { name: "Ajouter l'étape" }).click();
    await expect(page.getByText("Étape créée")).toBeVisible();
    await expect.poll(async () => (await stageNames(page)).at(-1)).toBe(createdName);

    // Renommage
    const row = page.getByRole("listitem").filter({ has: page.getByLabel(`Nom de l'étape ${createdName}`) });
    await row.getByLabel(`Nom de l'étape ${createdName}`).fill(renamedName);
    await row.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText("Étape mise à jour")).toBeVisible();
    await expect.poll(() => stageNames(page)).toContain(renamedName);

    // Réordonnancement : remonte d'un cran puis redescend pour restaurer l'état
    const renamedRow = page.getByRole("listitem").filter({ has: page.getByLabel(`Nom de l'étape ${renamedName}`) });
    await renamedRow.getByRole("button", { name: `Monter l'étape ${renamedName}` }).click();
    await expect.poll(async () => (await stageNames(page)).indexOf(renamedName)).toBe(4);
    await renamedRow.getByRole("button", { name: `Descendre l'étape ${renamedName}` }).click();
    await expect.poll(async () => (await stageNames(page)).indexOf(renamedName)).toBe(5);

    // Suppression (étape vide)
    await renamedRow.getByRole("button", { name: `Supprimer l'étape ${renamedName}` }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText(`« ${renamedName} » sera supprimée définitivement`)).toBeVisible();
    await dialog.getByRole("button", { name: "Supprimer" }).click();
    await expect(page.getByText("Étape supprimée")).toBeVisible();
    await expect.poll(() => stageNames(page)).toHaveLength(5);
    await expect.poll(() => stageNames(page)).not.toContain(renamedName);
  });

  test("suppression bloquée quand l'étape porte des contacts (K-17)", async ({ page, request }) => {
    await createByApi(request, { firstName: "Awa", lastName: "Bloquée" });
    await page.goto("/parametres/etapes");

    const nouveau = page.getByRole("listitem").filter({ has: page.getByLabel("Nom de l'étape Nouveau") });
    await expect(nouveau.getByRole("button", { name: "Supprimer l'étape Nouveau" })).toBeDisabled();
    await expect(nouveau.getByText(/contact\(s\) rattaché\(s\).*déplacez-les/)).toBeVisible();
  });
});
