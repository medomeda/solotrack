import { test as base, expect, type Page } from "@playwright/test";

import { AUTH_STATE_PATH, readCredentials, resetContacts } from "./helpers";
import { countContacts, resetCatalog, seedContacts, setRole, tagIdByName } from "./segmentation-db";
import { countSegments, createTagByName, insertSegment, removeTagByName, tagActivities } from "./segments-db";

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

const rows = (page: Page) => page.locator("tbody tr");
const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: text });
const segmentList = (page: Page) => page.getByRole("list", { name: "Segments enregistrés" });

async function names(page: Page): Promise<string[]> {
  return page.locator("tbody tr td:nth-child(2) a").allInnerTexts();
}

async function toggleFacet(page: Page, facet: string, option: string) {
  await page.getByRole("button", { name: new RegExp(`^${facet}( · \\d+)?$`) }).click();
  await page.getByRole("checkbox", { name: option, exact: true }).click();
  await page.keyboard.press("Escape");
}

async function saveAsSegment(page: Page, name: string) {
  await page.getByRole("button", { name: "Enregistrer comme Segment" }).click();
  const dialog = page.getByRole("dialog");
  await dialog.getByLabel("Nom du Segment").fill(name);
  await dialog.getByRole("button", { name: "Enregistrer", exact: true }).click();
  return dialog;
}

async function seedBase() {
  await seedContacts(email(), [
    {
      email: "aissatou@example.test",
      firstName: "Aïssatou",
      lastName: "Diallo",
      type: "prospect",
      tags: ["Chaud"],
      daysAgo: 5,
    },
    { email: "jean@example.test", firstName: "Jean", lastName: "Martin", type: "prospect", daysAgo: 60 },
    { email: "marie@example.test", firstName: "Marie", lastName: "Curie", type: "client", tags: ["Froid"], daysAgo: 3 },
    { email: "paul@example.test", firstName: "Paul", lastName: "Durand", type: "prospect", daysAgo: 10 },
  ]);
}

test.describe("Segments (épic 1.4)", () => {
  test("créer depuis un filtre, retrouver, appliquer, doublon, renommer, supprimer", async ({ page }) => {
    await seedBase();
    await page.goto("/contacts");
    // Pas de filtre : pas de bouton d'enregistrement
    await expect(page.getByRole("button", { name: "Enregistrer comme Segment" })).toHaveCount(0);

    await toggleFacet(page, "Type", "Prospect");
    await expect(rows(page)).toHaveCount(3);
    const dialog = await saveAsSegment(page, "  Mes prospects ");
    await expect(dialog).toHaveCount(0);
    await expect(toast(page, "Segment « Mes prospects » enregistré")).toBeVisible();
    expect(await countSegments(email())).toBe(1);

    // Écran Segments : nom, critères, effectif
    await page.goto("/segments");
    const list = segmentList(page);
    await expect(list.getByLabel("Nom du Segment Mes prospects", { exact: true })).toHaveValue("Mes prospects");
    await expect(list.getByText("Type : Prospect", { exact: true })).toBeVisible();
    await expect(list.getByText("3 contacts")).toBeVisible();

    // « Voir les contacts » ouvre la Liste avec les filtres du Segment
    await list.getByRole("link", { name: "Voir les contacts du Segment Mes prospects" }).click();
    await expect(page).toHaveURL(/\/contacts\?type=prospect$/);
    await expect(rows(page)).toHaveCount(3);

    // Appliquer depuis le sélecteur de la Liste
    await page.goto("/contacts");
    await expect(rows(page)).toHaveCount(4);
    await page.getByRole("button", { name: "Segments", exact: true }).click();
    await page.getByRole("button", { name: "Mes prospects", exact: true }).click();
    await expect(page).toHaveURL(/\/contacts\?type=prospect$/);
    await expect(rows(page)).toHaveCount(3);
    expect((await names(page)).sort()).toEqual(["Aïssatou Diallo", "Jean Martin", "Paul Durand"].sort());

    // Doublon à la casse près
    const dup = await saveAsSegment(page, "mes PROSPECTS");
    await expect(dup.getByRole("alert")).toHaveText("Un Segment porte déjà ce nom");
    await dup.getByRole("button", { name: "Annuler" }).click();
    expect(await countSegments(email())).toBe(1);

    // Renommer
    await page.goto("/segments");
    await page.getByLabel("Nom du Segment Mes prospects", { exact: true }).fill("Prospects actifs");
    await page.getByRole("button", { name: "Enregistrer", exact: true }).click();
    await expect(toast(page, "Segment renommé")).toBeVisible();
    await expect(page.getByLabel("Nom du Segment Prospects actifs", { exact: true })).toBeVisible();

    // Supprimer : les contacts restent
    const before = await countContacts(email());
    await page.getByRole("button", { name: "Supprimer le Segment Prospects actifs" }).click();
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("Les contacts ne sont pas supprimés");
    await confirm.getByRole("button", { name: "Supprimer" }).click();
    await expect(toast(page, "Segment supprimé")).toBeVisible();
    await expect(page.getByText("Aucun Segment pour le moment")).toBeVisible();
    await expect(page.getByText("Enregistrez le filtre comme Segment", { exact: false })).toBeVisible();
    expect(await countContacts(email())).toBe(before);
    expect(await countSegments(email())).toBe(0);
  });

  test("Segment glissant « depuis moins de N jours »", async ({ page }) => {
    await seedBase();
    await page.goto("/contacts");
    await page.getByRole("button", { name: /^Créé( · \d+)?$/ }).click();
    await page.getByRole("button", { name: "30 jours", exact: true }).click();
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/[?&]within=30/);
    await expect(rows(page)).toHaveCount(3);
    expect((await names(page)).sort()).toEqual(["Aïssatou Diallo", "Marie Curie", "Paul Durand"].sort());

    // Durée libre
    await page.getByRole("button", { name: /^Créé( · \d+)?$/ }).click();
    await page.getByLabel("Nombre de jours").fill("7");
    await page.keyboard.press("Escape");
    await expect(page).toHaveURL(/[?&]within=7/);
    await expect.poll(() => names(page).then((list) => list.sort())).toEqual(["Aïssatou Diallo", "Marie Curie"].sort());

    await saveAsSegment(page, "Récents");
    await expect(toast(page, "Segment « Récents » enregistré")).toBeVisible();

    await page.goto("/segments");
    await expect(page.getByText("Créé depuis moins de 7 jours", { exact: true })).toBeVisible();
    await expect(page.getByText("2 contacts")).toBeVisible();

    await page.getByRole("link", { name: "Voir les contacts du Segment Récents" }).click();
    await expect(page).toHaveURL(/within=7/);
    await expect(rows(page)).toHaveCount(2);
  });

  test("éditeur : voit et applique les Segments, ne peut ni créer ni modifier ni supprimer", async ({ page }) => {
    await seedBase();
    await insertSegment(email(), "Clients", { types: ["client"] });
    await setRole(email(), "editor");

    await page.goto("/segments");
    await expect(page.getByText("Lecture seule : seul un administrateur peut modifier les Segments.")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Clients" })).toBeVisible();
    await expect(page.getByText(/^1 contact\b/)).toBeVisible();
    await expect(page.getByRole("button", { name: /Supprimer le Segment/ })).toHaveCount(0);
    await expect(page.getByLabel("Nom du Segment Clients", { exact: true })).toHaveCount(0);

    await page.goto("/contacts");
    await page.getByRole("button", { name: "Segments", exact: true }).click();
    await page.getByRole("button", { name: "Clients", exact: true }).click();
    await expect(page).toHaveURL(/type=client/);
    await expect.poll(() => names(page)).toEqual(["Marie Curie"]);
    // Filtre actif mais pas d'enregistrement pour un éditeur
    await expect(page.getByRole("button", { name: "Enregistrer comme Segment" })).toHaveCount(0);
    expect(await countSegments(email())).toBe(1);
  });

  test("étiquette supprimée : le critère est ignoré et signalé", async ({ page }) => {
    await createTagByName(email(), "Éphémère");
    await seedContacts(email(), [
      { email: "a@example.test", firstName: "Alice", lastName: "Aa", type: "client", tags: ["Éphémère"] },
      { email: "b@example.test", firstName: "Bob", lastName: "Bb", type: "client" },
    ]);
    const tagId = await tagIdByName(email(), "Éphémère");
    await insertSegment(email(), "Avec étiquette", { tagIds: [tagId], types: ["client"] });

    await page.goto("/segments");
    await expect(page.getByText(/^1 contact\b/)).toBeVisible();
    await expect(page.getByText("Étiquette : Éphémère", { exact: true })).toBeVisible();

    await removeTagByName(email(), "Éphémère");
    await page.reload();
    await expect(page.getByRole("status").filter({ hasText: "1 critère ignoré" })).toBeVisible();
    await expect(page.getByText("2 contacts")).toBeVisible();
    await expect(page.getByText("Type : Client", { exact: true })).toBeVisible();

    // L'application dans la Liste n'utilise plus l'étiquette disparue
    await page.getByRole("link", { name: "Voir les contacts du Segment Avec étiquette" }).click();
    await expect(page).toHaveURL(/\/contacts\?type=client$/);
    await expect(rows(page)).toHaveCount(2);
  });

  test("action groupée : une Activité « étiquette ajoutée » par contact réellement modifié", async ({ page }) => {
    await seedBase();
    await page.goto("/contacts");
    await page.getByRole("checkbox", { name: "Sélectionner Paul Durand", exact: true }).click();
    await page.getByRole("checkbox", { name: "Sélectionner Aïssatou Diallo", exact: true }).click();
    await page.getByRole("button", { name: "Ajouter une étiquette" }).click();
    await page.getByRole("option", { name: "Chaud" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Ajouter l'étiquette" }).click();
    await expect(toast(page, "1 contact modifié, 1 déjà à jour")).toBeVisible();

    // Aïssatou avait déjà « Chaud » : seul Paul reçoit une Activité
    expect(await tagActivities(email())).toEqual([
      { contactEmail: "paul@example.test", type: "tag_added", tagName: "Chaud" },
    ]);
  });
});
