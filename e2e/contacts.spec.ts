import { type APIRequestContext, test as base, expect, type Page } from "@playwright/test";

import { AUTH_STATE_PATH, readCredentials, resetContacts, uniqueE2EEmail } from "./helpers";

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const FICHE_URL = /\/contacts\/[0-9a-f-]{36}$/;

// Aucun dialogue natif (confirm, alert, prompt) ne doit jamais s'ouvrir : s'il y en a un, le test échoue à la fin.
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

/** Crée un contact par l'API (session de test) et renvoie son identifiant. */
async function createByApi(
  request: APIRequestContext,
  data: { email?: string; firstName?: string; lastName?: string; phone?: string } = {},
): Promise<{ id: string; email: string }> {
  const email = data.email ?? uniqueE2EEmail("c");
  const response = await request.post("/api/contacts", { data: { ...data, email } });
  expect(response.status()).toBe(201);
  const body = (await response.json()) as { data: { id: string } };
  return { id: body.data.id, email };
}

/** « Supprimer le contact » vit désormais dans le menu « Plus d'actions » de l'en-tête de la fiche. */
async function clickDeleteContact(page: Page) {
  await page.getByRole("button", { name: "Plus d'actions" }).click();
  await page.getByRole("menuitem", { name: "Supprimer le contact" }).click();
}

async function fillNewContact(
  page: Page,
  values: { email: string; firstName?: string; lastName?: string; phone?: string },
) {
  await page.goto("/contacts");
  await page.getByRole("button", { name: "Nouveau contact" }).click();
  const dialog = page.getByRole("dialog", { name: "Nouveau contact" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel("E-mail").fill(values.email);
  if (values.firstName) await dialog.getByLabel("Prénom").fill(values.firstName);
  if (values.lastName) await dialog.getByLabel("Nom", { exact: true }).fill(values.lastName);
  if (values.phone) await dialog.getByLabel("Téléphone").fill(values.phone);
  return dialog;
}

test.describe("Liste et création", () => {
  test("état vide : message d'accueil et bouton « Nouveau contact »", async ({ page }) => {
    await page.goto("/contacts");
    await expect(page.getByRole("heading", { level: 1, name: "Contacts" })).toBeVisible();
    await expect(page.getByText("Aucun contact pour le moment")).toBeVisible();
    await expect(page.getByRole("button", { name: "Nouveau contact" })).toBeVisible();
  });

  test("création complète : arrivée sur la fiche (h1 = nom complet), puis présence dans la Liste", async ({ page }) => {
    const email = uniqueE2EEmail("creation");
    const dialog = await fillNewContact(page, { email, firstName: "Awa", lastName: "Diallo", phone: "0601020304" });

    await dialog.getByLabel("Type").click();
    await page.getByRole("option", { name: "Client" }).click();
    await dialog.getByLabel("Étape initiale").click();
    await page.getByRole("option", { name: "Contacté" }).click();
    await dialog.getByRole("button", { name: "Créer le contact" }).click();

    await expect(page).toHaveURL(FICHE_URL);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Awa Diallo");
    await expect(page.getByRole("button", { name: "Modifier E-mail" })).toHaveText(email);
    await expect(page.getByRole("button", { name: "Modifier Téléphone" })).toHaveText("0601020304");
    await expect(page.getByLabel("Type", { exact: true })).toHaveText("Client");
    await expect(page.getByLabel("Étape", { exact: true })).toHaveText("Contacté");

    await page.goto("/contacts");
    await expect(page.getByRole("link", { name: "Awa Diallo" })).toBeVisible();
    await expect(page.getByRole("cell", { name: email })).toBeVisible();
  });

  test("création avec l'e-mail seul : le nom affiché est l'e-mail", async ({ page }) => {
    const email = uniqueE2EEmail("seul");
    const dialog = await fillNewContact(page, { email });
    await dialog.getByRole("button", { name: "Créer le contact" }).click();
    await expect(page).toHaveURL(FICHE_URL);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(email);
  });

  test("e-mail invalide ou vide : message en français, boîte ouverte, aucun contact créé", async ({ page }) => {
    const dialog = await fillNewContact(page, { email: "a@b" });
    await dialog.getByRole("button", { name: "Créer le contact" }).click();
    await expect(dialog.getByText("Adresse e-mail invalide")).toBeVisible();
    await expect(dialog).toBeVisible();

    await dialog.getByLabel("E-mail").fill("");
    await dialog.getByRole("button", { name: "Créer le contact" }).click();
    await expect(dialog.getByText("Adresse e-mail obligatoire")).toBeVisible();

    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();
    await page.goto("/contacts");
    await expect(page.getByText("Aucun contact pour le moment")).toBeVisible();
  });

  test("doublon avec une autre casse : « Ce contact existe déjà » et lien « Voir la fiche »", async ({
    page,
    request,
  }) => {
    const existing = await createByApi(request, { email: uniqueE2EEmail("doublon"), firstName: "Existant" });
    const dialog = await fillNewContact(page, { email: `  ${existing.email.toUpperCase()}  `, firstName: "Nouveau" });
    await dialog.getByRole("button", { name: "Créer le contact" }).click();

    await expect(dialog.getByText("Ce contact existe déjà")).toBeVisible();
    const link = dialog.getByRole("link", { name: "Voir la fiche" });
    await expect(link).toHaveAttribute("href", `/contacts/${existing.id}`);
    await link.click();
    await expect(page).toHaveURL(`/contacts/${existing.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Existant");

    // Aucun second contact n'a été créé
    await page.goto("/contacts");
    await expect(page.getByText("1 contact", { exact: true })).toBeVisible();
  });

  test("HTML et accents dans le nom : affichés littéralement, jamais interprétés", async ({ page }) => {
    const dialog = await fillNewContact(page, {
      email: uniqueE2EEmail("html"),
      firstName: "<b>x</b>",
      lastName: "Éloïse",
    });
    await dialog.getByRole("button", { name: "Créer le contact" }).click();

    await expect(page).toHaveURL(FICHE_URL);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("<b>x</b> Éloïse");
    await expect(page.locator("main b, h1 b")).toHaveCount(0);

    await page.goto("/contacts");
    await expect(page.getByRole("link", { name: "<b>x</b> Éloïse" })).toBeVisible();
    await expect(page.locator("table b")).toHaveCount(0);
  });

  test("pagination : 51 contacts répartis sur deux pages de 50", async ({ page, request }) => {
    test.setTimeout(120_000);
    const emails = Array.from({ length: 51 }, (_, i) => uniqueE2EEmail(`p${i}`));
    for (let start = 0; start < emails.length; start += 10) {
      const batch = emails.slice(start, start + 10);
      const responses = await Promise.all(batch.map((email) => request.post("/api/contacts", { data: { email } })));
      for (const response of responses) expect(response.status()).toBe(201);
    }

    await page.goto("/contacts");
    const nav = page.getByRole("navigation", { name: "Pagination des contacts" });
    await expect(page.getByText("51 contacts")).toBeVisible();
    await expect(nav.getByText("Page 1 sur 2")).toBeVisible();
    await expect(page.getByRole("row")).toHaveCount(51); // 50 lignes + l'en-tête
    await expect(nav.getByRole("button", { name: "Page précédente" })).toBeDisabled();

    await nav.getByRole("link", { name: "Page suivante" }).click();
    await expect(page).toHaveURL(/\/contacts\?page=2$/);
    await expect(nav.getByText("Page 2 sur 2")).toBeVisible();
    await expect(page.getByRole("row")).toHaveCount(2); // 1 ligne + l'en-tête
    await expect(nav.getByRole("button", { name: "Page suivante" })).toBeDisabled();

    await nav.getByRole("link", { name: "Page précédente" }).click();
    await expect(nav.getByText("Page 1 sur 2")).toBeVisible();
    await expect(page.getByRole("row")).toHaveCount(51);
  });
});

test.describe("Fiche : édition en ligne", () => {
  test("Prénom : saisie + Entrée, persistant après rechargement", async ({ page, request }) => {
    const { id } = await createByApi(request, { firstName: "Awa" });
    await page.goto(`/contacts/${id}`);

    await page.getByRole("button", { name: "Modifier Prénom" }).click();
    await page.getByLabel("Prénom", { exact: true }).fill("Marie");
    await page.getByLabel("Prénom", { exact: true }).press("Enter");
    await expect(page.getByRole("button", { name: "Modifier Prénom" })).toHaveText("Marie");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Marie");

    await page.reload();
    await expect(page.getByRole("button", { name: "Modifier Prénom" })).toHaveText("Marie");
  });

  test("Échap annule la saisie", async ({ page, request }) => {
    const { id } = await createByApi(request, { firstName: "Awa" });
    await page.goto(`/contacts/${id}`);

    await page.getByRole("button", { name: "Modifier Prénom" }).click();
    await page.getByLabel("Prénom", { exact: true }).fill("Annulé");
    await page.getByLabel("Prénom", { exact: true }).press("Escape");
    await expect(page.getByRole("button", { name: "Modifier Prénom" })).toHaveText("Awa");

    await page.reload();
    await expect(page.getByRole("button", { name: "Modifier Prénom" })).toHaveText("Awa");
  });

  test("e-mail invalide : message en français, rien d'enregistré, valeur d'origine conservée", async ({
    page,
    request,
  }) => {
    const { id, email } = await createByApi(request);
    await page.goto(`/contacts/${id}`);

    await page.getByRole("button", { name: "Modifier E-mail" }).click();
    await page.getByLabel("E-mail", { exact: true }).fill("pas-un-email");
    await page.getByLabel("E-mail", { exact: true }).press("Enter");
    await expect(page.locator("#contact-email-error")).toHaveText("Adresse e-mail invalide");

    await page.getByLabel("E-mail", { exact: true }).press("Escape");
    await expect(page.getByRole("button", { name: "Modifier E-mail" })).toHaveText(email);
    await page.reload();
    await expect(page.getByRole("button", { name: "Modifier E-mail" })).toHaveText(email);
  });

  test("e-mail déjà pris : refus avec lien « Voir la fiche », valeur restaurée", async ({ page, request }) => {
    const first = await createByApi(request, { firstName: "Premier" });
    const second = await createByApi(request, { firstName: "Second" });
    await page.goto(`/contacts/${second.id}`);

    await page.getByRole("button", { name: "Modifier E-mail" }).click();
    await page.getByLabel("E-mail", { exact: true }).fill(first.email.toUpperCase());
    await page.getByLabel("E-mail", { exact: true }).press("Enter");

    const error = page.locator("#contact-email-error");
    await expect(error).toContainText("Ce contact existe déjà");
    await expect(error.getByRole("link", { name: "Voir la fiche" })).toHaveAttribute("href", `/contacts/${first.id}`);
    await expect(page.getByRole("button", { name: "Modifier E-mail" })).toHaveText(second.email);
  });

  test("Score : 42 accepté et persistant, valeur négative refusée", async ({ page, request }) => {
    const { id } = await createByApi(request);
    await page.goto(`/contacts/${id}`);

    await page.getByRole("button", { name: "Modifier Score" }).click();
    await page.getByLabel("Score", { exact: true }).fill("42");
    await page.getByLabel("Score", { exact: true }).press("Enter");
    await expect(page.getByRole("button", { name: "Modifier Score" })).toHaveText("42");
    await page.reload();
    await expect(page.getByRole("button", { name: "Modifier Score" })).toHaveText("42");

    await page.getByRole("button", { name: "Modifier Score" }).click();
    await page.getByLabel("Score", { exact: true }).fill("-5");
    await page.getByLabel("Score", { exact: true }).press("Enter");
    await expect(page.locator("#contact-lead-score-error")).toHaveText("Le score ne peut pas être négatif");
    await page.getByLabel("Score", { exact: true }).press("Escape");
    await page.reload();
    await expect(page.getByRole("button", { name: "Modifier Score" })).toHaveText("42");
  });

  test("Type et Étape : menus persistés après rechargement", async ({ page, request }) => {
    const { id } = await createByApi(request);
    await page.goto(`/contacts/${id}`);
    await expect(page.getByLabel("Type", { exact: true })).toHaveText("Prospect");

    await page.getByLabel("Type", { exact: true }).click();
    await page.getByRole("option", { name: "Élève" }).click();
    await expect(page.getByLabel("Type", { exact: true })).toHaveText("Élève");

    await page.getByLabel("Étape", { exact: true }).click();
    await page.getByRole("option", { name: "Qualifié" }).click();
    await expect(page.getByLabel("Étape", { exact: true })).toHaveText("Qualifié");

    await page.reload();
    await expect(page.getByLabel("Type", { exact: true })).toHaveText("Élève");
    await expect(page.getByLabel("Étape", { exact: true })).toHaveText("Qualifié");
  });

  test("Étiquettes : case « Chaud » cochée, pastille visible, persistante", async ({ page, request }) => {
    const { id } = await createByApi(request);
    await page.goto(`/contacts/${id}`);
    const pastilles = page.getByRole("list", { name: "Étiquettes du contact" });
    await expect(page.getByText("Aucune étiquette")).toBeVisible();

    await page.getByRole("button", { name: "Modifier les étiquettes" }).click();
    await page.getByRole("checkbox", { name: "Chaud" }).click();
    await expect(page.getByRole("checkbox", { name: "Chaud" })).toBeChecked();
    await expect(pastilles.getByText("Chaud")).toBeVisible();
    await page.keyboard.press("Escape");

    await page.reload();
    await expect(pastilles.getByText("Chaud")).toBeVisible();

    // Et elle se retire de la même façon
    await page.getByRole("button", { name: "Modifier les étiquettes" }).click();
    await page.getByRole("checkbox", { name: "Chaud" }).click();
    await expect(page.getByText("Aucune étiquette")).toBeVisible();
  });

  test("Origine : lecture seule, aucun bouton « Modifier Origine »", async ({ page, request }) => {
    const { id } = await createByApi(request);
    await page.goto(`/contacts/${id}`);
    await expect(page.getByText("Origine", { exact: true })).toBeVisible();
    await expect(page.getByText("Non renseignée")).toBeVisible();
    await expect(page.getByRole("button", { name: "Modifier Origine" })).toHaveCount(0);
    await expect(page.getByLabel("Origine")).toHaveCount(0);
  });
});

test.describe("Fiche : notes libres", () => {
  test("sauvegarde automatique sans quitter le champ, persistante après rechargement (C-16)", async ({
    page,
    request,
  }) => {
    const { id } = await createByApi(request);
    await page.goto(`/contacts/${id}`);

    const notes = page.getByLabel("Notes libres");
    await notes.fill("Rappeler mardi, très motivée.");
    await expect(notes).toBeFocused();
    await expect(page.getByText("Enregistré", { exact: true })).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Notes libres")).toHaveValue("Rappeler mardi, très motivée.");
  });

  test("échec de sauvegarde : message visible puis « Réessayer » rétablit la sauvegarde (C-17)", async ({
    page,
    request,
  }) => {
    const { id } = await createByApi(request);
    await page.goto(`/contacts/${id}`);
    await expect(page.getByLabel("Notes libres")).toBeVisible();

    // Les Server Actions sont des POST portant l'en-tête « Next-Action » : on les coupe
    const blockServerActions = (route: import("@playwright/test").Route) =>
      route.request().headers()["next-action"] ? route.abort("failed") : route.continue();
    await page.route("**/contacts/**", blockServerActions);

    const notes = page.getByLabel("Notes libres");
    await notes.fill("Note à ne pas perdre");
    await expect(page.getByText("Échec de l'enregistrement")).toBeVisible();
    const retry = page.getByRole("button", { name: "Réessayer" });
    await expect(retry).toBeVisible();
    await expect(notes).toHaveValue("Note à ne pas perdre"); // aucune perte silencieuse

    await page.unroute("**/contacts/**", blockServerActions);
    await retry.click();
    await expect(page.getByText("Enregistré", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Réessayer" })).toHaveCount(0);

    await page.reload();
    await expect(page.getByLabel("Notes libres")).toHaveValue("Note à ne pas perdre");
  });
});

test.describe("Fiche : suppression et fiche introuvable", () => {
  test("annuler ne supprime rien, confirmer supprime définitivement (C-18, C-19, C-21)", async ({ page, request }) => {
    const { id } = await createByApi(request, { firstName: "Awa", lastName: "Diallo" });
    await page.goto(`/contacts/${id}`);

    // Annulation
    await clickDeleteContact(page);
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByRole("heading", { name: "Supprimer ce contact ?" })).toBeVisible();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toBeHidden();
    await page.reload();
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Awa Diallo");

    // Confirmation
    await clickDeleteContact(page);
    await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer définitivement" }).click();
    await expect(page).toHaveURL(/\/contacts$/);
    await expect(page.getByText("Aucun contact pour le moment")).toBeVisible();
    await expect(page.getByRole("link", { name: "Awa Diallo" })).toHaveCount(0);

    // L'ancienne adresse de la fiche est introuvable
    await page.goto(`/contacts/${id}`);
    await expect(page.getByText("Contact introuvable")).toBeVisible();
  });

  test("l'e-mail d'un contact supprimé redevient disponible (C-22)", async ({ page, request }) => {
    const { id, email } = await createByApi(request);
    await page.goto(`/contacts/${id}`);
    await clickDeleteContact(page);
    await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer définitivement" }).click();
    await expect(page).toHaveURL(/\/contacts$/);

    const again = await request.post("/api/contacts", { data: { email } });
    expect(again.status()).toBe(201);
  });

  test("identifiant de fiche inexistant ou mal formé : « Contact introuvable »", async ({ page }) => {
    for (const id of [UNKNOWN_ID, "pas-un-uuid"]) {
      await page.goto(`/contacts/${id}`);
      await expect(page.getByText("Contact introuvable")).toBeVisible();
      await expect(page.getByRole("link", { name: "Retour aux contacts" })).toBeVisible();
    }
  });
});
