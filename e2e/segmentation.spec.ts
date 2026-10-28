import { test as base, expect, type Page } from "@playwright/test";

import { AUTH_STATE_PATH, readCredentials, resetContacts } from "./helpers";
import {
  contactHasTag,
  countContacts,
  countTagLinks,
  ensureSource,
  resetCatalog,
  seedContacts,
  seedMassContacts,
  setRole,
  stageChangeActivities,
  stageNameOf,
  tagContactsByType,
  tagFirstContacts,
  tagIdByName,
} from "./segmentation-db";
import { readFileSync } from "node:fs";

// Aucun dialogue natif ne doit s'ouvrir pendant les parcours de segmentation.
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

// Les contacts, étiquettes et origines créés vivent dans le workspace de l'utilisateur de test (base blm_test).
test.beforeEach(async () => {
  await resetContacts(email());
  await resetCatalog(email());
});
test.afterEach(async () => {
  await resetContacts(email());
  await resetCatalog(email());
});

/** AAAA-MM-JJ (fuseau Paris) du jour situé `daysAgo` jours avant maintenant. */
function parisDate(daysAgo: number): string {
  return new Intl.DateTimeFormat("sv-SE", {
    timeZone: "Europe/Paris",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(Date.now() - daysAgo * 86_400_000));
}

const rows = (page: Page) => page.locator("tbody tr");
const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: text });

/** Noms affichés dans la colonne « Contact », dans l'ordre des lignes. */
async function names(page: Page): Promise<string[]> {
  return page.locator("tbody tr td:nth-child(2) a").allInnerTexts();
}

async function toggleFacet(page: Page, facet: string, option: string) {
  await page.getByRole("button", { name: new RegExp(`^${facet}( · \\d+)?$`) }).click();
  await page.getByRole("checkbox", { name: option, exact: true }).click();
  await page.keyboard.press("Escape");
}

async function setCreatedRange(page: Page, range: { from?: string; to?: string }) {
  await page.getByRole("button", { name: /^Créé( · \d+)?$/ }).click();
  if (range.from) await page.getByLabel("Créé depuis le", { exact: true }).fill(range.from);
  if (range.to) await page.getByLabel("Créé jusqu'au", { exact: true }).fill(range.to);
  await page.keyboard.press("Escape");
}

/** Six contacts aux profils variés (jours = ancienneté de la création). */
async function seedBase() {
  await ensureSource(email(), "Webinaire");
  await seedContacts(email(), [
    {
      email: "aissatou@example.test",
      firstName: "Aïssatou",
      lastName: "Diallo",
      type: "prospect",
      stage: "Nouveau",
      tags: ["Chaud"],
      daysAgo: 5,
    },
    {
      email: "jean@example.test",
      firstName: "Jean",
      lastName: "Martin",
      type: "prospect",
      stage: "Contacté",
      tags: ["Chaud"],
      daysAgo: 60,
    },
    {
      email: "marie@example.test",
      firstName: "Marie",
      lastName: "Curie",
      type: "client",
      stage: "Client",
      tags: ["Froid"],
      daysAgo: 3,
    },
    {
      email: "paul@example.test",
      firstName: "Paul",
      lastName: "Durand",
      type: "prospect",
      stage: "Nouveau",
      source: "Webinaire",
      daysAgo: 10,
    },
    {
      email: "zoe@example.test",
      firstName: "Zoé",
      lastName: "Zola",
      type: "student",
      stage: "Élève actif",
      source: "Webinaire",
      tags: ["Chaud", "Tiède"],
      daysAgo: 20,
    },
    {
      email: "amelie@example.test",
      firstName: "Amélie",
      lastName: "Poulain",
      type: "prospect",
      stage: "Qualifié",
      source: "Webinaire",
      tags: ["Chaud"],
      daysAgo: 15,
    },
  ]);
}

const ALL = ["Marie Curie", "Aïssatou Diallo", "Paul Durand", "Amélie Poulain", "Zoé Zola", "Jean Martin"]; // création décroissante

test.describe("Recherche (épic 1.4)", () => {
  test("nom, résumé, adresse, casse et accents, effacement", async ({ page }) => {
    await seedBase();
    await page.goto("/contacts");
    await expect(rows(page)).toHaveCount(6);
    expect(await names(page)).toEqual(ALL);
    await expect(page.getByText("6 contacts", { exact: true })).toBeVisible();

    const search = page.getByLabel("Rechercher un contact");

    await search.fill("Durand");
    await expect(page).toHaveURL(/[?&]q=Durand/);
    await expect(rows(page)).toHaveCount(1);
    await expect.poll(() => names(page)).toEqual(["Paul Durand"]);
    await expect(page.getByText("1 résultat sur 6 contacts", { exact: true })).toBeVisible();

    // Insensible à la casse et aux accents
    await search.fill("aissatou");
    await expect(page).toHaveURL(/[?&]q=aissatou/);
    await expect.poll(() => names(page)).toEqual(["Aïssatou Diallo"]);

    await search.fill("AMELIE");
    await expect.poll(() => names(page)).toEqual(["Amélie Poulain"]);

    // Par adresse e-mail et plusieurs mots (chacun doit se retrouver)
    await search.fill("zoe@example");
    await expect(rows(page)).toHaveCount(1);
    await search.fill("jean martin");
    await expect.poll(() => names(page)).toEqual(["Jean Martin"]);

    // Aucun résultat, puis effacement
    await search.fill("zzzz-introuvable");
    await expect(page.getByText("Aucun contact ne correspond à ces filtres")).toBeVisible();
    await search.fill("Durand");
    await expect(rows(page)).toHaveCount(1);
    await page.getByRole("button", { name: "Vider la recherche" }).click();
    await expect(rows(page)).toHaveCount(6);
    await expect(page).not.toHaveURL(/[?&]q=/);
    await expect(search).toHaveValue("");
  });

  test("caractères spéciaux : recherche littérale, aucune erreur", async ({ page }) => {
    await seedBase();
    await page.goto("/contacts");
    const search = page.getByLabel("Rechercher un contact");
    for (const text of ["%", "_", "'; drop table contacts; --", "\\"]) {
      await search.fill(text);
      await expect(page.getByText("Aucun contact ne correspond à ces filtres")).toBeVisible();
    }
    await search.fill("");
    await expect(rows(page)).toHaveCount(6);
  });
});

test.describe("Filtres (épic 1.4)", () => {
  test.beforeEach(async () => {
    await seedBase();
  });

  test("Type, Étape, Origine, Étiquette (dont « Sans étiquette »), dates", async ({ page }) => {
    await page.goto("/contacts");
    await expect(rows(page)).toHaveCount(6);

    // Type : OU dans la facette
    await toggleFacet(page, "Type", "Prospect");
    await expect(rows(page)).toHaveCount(4);
    await expect(page).toHaveURL(/type=prospect/);
    await expect(page.getByText("4 résultats sur 6 contacts", { exact: true })).toBeVisible();
    await toggleFacet(page, "Type", "Client");
    await expect(rows(page)).toHaveCount(5);
    await toggleFacet(page, "Type", "Prospect");
    await toggleFacet(page, "Type", "Client");
    await expect(rows(page)).toHaveCount(6);

    // Étape
    await toggleFacet(page, "Étape", "Nouveau");
    await expect(rows(page)).toHaveCount(2);
    expect((await names(page)).sort()).toEqual(["Aïssatou Diallo", "Paul Durand"]);
    await toggleFacet(page, "Étape", "Client");
    await expect(rows(page)).toHaveCount(3);
    await page.getByRole("button", { name: "Réinitialiser", exact: true }).click();
    await expect(rows(page)).toHaveCount(6);

    // Origine
    await toggleFacet(page, "Origine", "Webinaire");
    await expect(rows(page)).toHaveCount(3);
    expect((await names(page)).sort()).toEqual(["Amélie Poulain", "Paul Durand", "Zoé Zola"]);
    await page.getByRole("button", { name: "Réinitialiser", exact: true }).click();

    // Étiquette
    await toggleFacet(page, "Étiquette", "Chaud");
    await expect(rows(page)).toHaveCount(4);
    await toggleFacet(page, "Étiquette", "Chaud");
    await toggleFacet(page, "Étiquette", "Sans étiquette");
    await expect(rows(page)).toHaveCount(1);
    expect(await names(page)).toEqual(["Paul Durand"]);
    await expect(page).toHaveURL(/tag=none/);
    // Chaud OU Sans étiquette
    await toggleFacet(page, "Étiquette", "Chaud");
    await expect(rows(page)).toHaveCount(5);
    await toggleFacet(page, "Étiquette", "Sans étiquette");
    await toggleFacet(page, "Étiquette", "Chaud");
    await toggleFacet(page, "Étiquette", "Froid");
    await toggleFacet(page, "Étiquette", "Tiède");
    await expect(rows(page)).toHaveCount(2);
    expect((await names(page)).sort()).toEqual(["Marie Curie", "Zoé Zola"]);
    await page.getByRole("button", { name: "Réinitialiser", exact: true }).click();
    await expect(rows(page)).toHaveCount(6);

    // Dates de création : depuis / jusqu'au (bornes incluses)
    await setCreatedRange(page, { from: parisDate(30) });
    await expect(rows(page)).toHaveCount(5);
    expect(await names(page)).not.toContain("Jean Martin");
    await expect(page).toHaveURL(new RegExp(`from=${parisDate(30)}`));
    await setCreatedRange(page, { to: parisDate(12) });
    await expect(rows(page)).toHaveCount(2);
    expect((await names(page)).sort()).toEqual(["Amélie Poulain", "Zoé Zola"]);
    await expect(page.getByRole("button", { name: "Créé · 2", exact: true })).toBeVisible();
  });

  test("combinaison : ET entre facettes, Réinitialiser, rechargement conserve l'état", async ({ page }) => {
    await page.goto("/contacts");
    await toggleFacet(page, "Type", "Prospect");
    await toggleFacet(page, "Étiquette", "Chaud");
    await toggleFacet(page, "Origine", "Webinaire");
    await expect(rows(page)).toHaveCount(1);
    expect(await names(page)).toEqual(["Amélie Poulain"]);
    await page.getByLabel("Rechercher un contact").fill("poulain");
    await expect(page).toHaveURL(/q=poulain/);
    await expect(rows(page)).toHaveCount(1);

    // Le rechargement conserve la recherche et les facettes
    await page.reload();
    await expect(rows(page)).toHaveCount(1);
    expect(await names(page)).toEqual(["Amélie Poulain"]);
    await expect(page.getByLabel("Rechercher un contact")).toHaveValue("poulain");
    await expect(page.getByRole("button", { name: "Type · 1", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Étiquette · 1", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Origine · 1", exact: true })).toBeVisible();

    // Retour arrière fidèle : on revient à l'état précédent de l'historique
    await page.goBack();
    await expect(page).not.toHaveURL(/q=poulain/);

    await page.getByRole("button", { name: "Réinitialiser", exact: true }).click();
    await expect(rows(page)).toHaveCount(6);
    await expect(page).toHaveURL(/\/contacts$/);
    await expect(page.getByLabel("Rechercher un contact")).toHaveValue("");
    await expect(page.getByRole("button", { name: "Réinitialiser", exact: true })).toHaveCount(0);
  });

  test("lien direct avec paramètres d'URL, et valeurs invalides sans crash", async ({ page }) => {
    await page.goto("/contacts?type=client");
    await expect(rows(page)).toHaveCount(1);
    expect(await names(page)).toEqual(["Marie Curie"]);
    await expect(page.getByRole("button", { name: "Type · 1", exact: true })).toBeVisible();

    await page.goto(`/contacts?type=prospect&q=${encodeURIComponent("aïssatou")}&from=${parisDate(30)}`);
    expect(await names(page)).toEqual(["Aïssatou Diallo"]);

    // Valeurs invalides : ignorées, la liste complète s'affiche
    const response = await page.goto(
      "/contacts?type=nimportequoi&stage=pas-un-uuid&source=123&tag=xyz&from=2026-02-30&to=demain&sort=bogus&dir=zz&page=-3&q=%00",
    );
    expect(response?.status()).toBe(200);
    await expect(rows(page)).toHaveCount(6);
    // Identifiants de facette valides mais inconnus : aucun résultat, pas d'erreur
    const unknownId = "00000000-0000-4000-8000-000000000000";
    const unknown = await page.goto(`/contacts?stage=${unknownId}&tag=${unknownId}`);
    expect(unknown?.status()).toBe(200);
    await expect(page.getByText("Aucun contact ne correspond à ces filtres")).toBeVisible();
    // Page hors limites : ramenée dans la plage
    await page.goto("/contacts?page=999");
    await expect(rows(page)).toHaveCount(6);
    await expect(page.getByText("Page 1 sur 1")).toBeVisible();
  });

  test("CRITÈRE DE FIN D'ÉPIC : prospects chauds créés il y a moins d'un mois en quelques clics", async ({ page }) => {
    await page.goto("/contacts");
    await toggleFacet(page, "Type", "Prospect");
    await toggleFacet(page, "Étiquette", "Chaud");
    await setCreatedRange(page, { from: parisDate(30) });

    // Aïssatou (5 j) et Amélie (15 j) : Jean est chaud mais vieux de 60 j, Zoé est un élève, Paul n'a pas d'étiquette
    await expect(rows(page)).toHaveCount(2);
    expect(await names(page)).toEqual(["Aïssatou Diallo", "Amélie Poulain"]);
    await expect(page.getByText("2 résultats sur 6 contacts", { exact: true })).toBeVisible();
    await expect(page).toHaveURL(/type=prospect/);
    await expect(page).toHaveURL(/tag=/);
    await expect(page).toHaveURL(/from=/);
  });
});

test.describe("Tri (épic 1.4)", () => {
  test.beforeEach(async () => {
    await seedBase();
  });

  test("Contact puis Créé le : aria-sort, ordre réel, adresse", async ({ page }) => {
    await page.goto("/contacts");
    const contactHeader = page.getByRole("columnheader", { name: "Contact", exact: true });
    const createdHeader = page.getByRole("columnheader", { name: "Créé le", exact: true });
    await expect(createdHeader).toHaveAttribute("aria-sort", "descending");
    await expect(contactHeader).toHaveAttribute("aria-sort", "none");

    await contactHeader.getByRole("button").click();
    await expect(contactHeader).toHaveAttribute("aria-sort", "ascending");
    await expect(createdHeader).toHaveAttribute("aria-sort", "none");
    await expect(page).toHaveURL(/sort=name/);
    await expect(page).toHaveURL(/dir=asc/);
    expect(await names(page)).toEqual([
      "Marie Curie",
      "Aïssatou Diallo",
      "Paul Durand",
      "Jean Martin",
      "Amélie Poulain",
      "Zoé Zola",
    ]);

    await contactHeader.getByRole("button").click();
    await expect(contactHeader).toHaveAttribute("aria-sort", "descending");
    expect(await names(page)).toEqual([
      "Zoé Zola",
      "Amélie Poulain",
      "Jean Martin",
      "Paul Durand",
      "Aïssatou Diallo",
      "Marie Curie",
    ]);

    await createdHeader.getByRole("button").click();
    await expect(createdHeader).toHaveAttribute("aria-sort", "descending");
    expect(await names(page)).toEqual(ALL);
    await createdHeader.getByRole("button").click();
    await expect(createdHeader).toHaveAttribute("aria-sort", "ascending");
    expect(await names(page)).toEqual([...ALL].reverse());
    await expect(page).toHaveURL(/dir=asc/);

    // Le tri survit au rechargement
    await page.reload();
    await expect(createdHeader).toHaveAttribute("aria-sort", "ascending");
    expect(await names(page)).toEqual([...ALL].reverse());
  });
});

test.describe("Jeu volumineux : pagination, portée « tous les résultats »", () => {
  test.beforeEach(async () => {
    await seedMassContacts(email(), 70, { type: "client", prefix: "C" });
    await seedMassContacts(email(), 50, { type: "prospect", prefix: "P" });
  });

  test("pagination avec filtre : liens, total, « Page X sur Y » et tri conservés", async ({ page }) => {
    await page.goto("/contacts");
    await expect(page.getByText("Page 1 sur 3")).toBeVisible();
    await toggleFacet(page, "Type", "Client");
    await expect(page.getByText("70 résultats sur 120 contacts", { exact: true })).toBeVisible();
    await expect(page.getByText("Page 1 sur 2")).toBeVisible();
    await expect(rows(page)).toHaveCount(50);

    const next = page.getByRole("link", { name: "Page suivante" });
    await expect(next).toHaveAttribute("href", /type=client/);
    await expect(next).toHaveAttribute("href", /page=2/);
    await next.click();
    await expect(page).toHaveURL(/page=2/);
    await expect(page).toHaveURL(/type=client/);
    await expect(page.getByText("Page 2 sur 2")).toBeVisible();
    await expect(rows(page)).toHaveCount(20);
    await expect(page.getByText("70 résultats sur 120 contacts", { exact: true })).toBeVisible();

    const previous = page.getByRole("link", { name: "Page précédente" });
    await expect(previous).toHaveAttribute("href", /type=client/);

    // Tri conservé en changeant de page
    await page.goto("/contacts?type=client&sort=name&dir=asc");
    expect((await names(page))[0]).toBe("C001 Masse");
    await page.getByRole("link", { name: "Page suivante" }).click();
    await expect(page).toHaveURL(/sort=name/);
    await expect(page).toHaveURL(/dir=asc/);
    await expect(page.getByText("Page 2 sur 2")).toBeVisible();
    const second = await names(page);
    expect(second[0]).toBe("C051 Masse");
    expect(second).toHaveLength(20);
    await expect(page.getByRole("columnheader", { name: "Contact", exact: true })).toHaveAttribute(
      "aria-sort",
      "ascending",
    );
  });

  test("portée « tous les résultats du filtre » : nombre exact confirmé, déjà à jour comptés", async ({ page }) => {
    await tagContactsByType(email(), "client", "Chaud", 10);
    await page.goto("/contacts?type=client");
    await expect(rows(page)).toHaveCount(50);

    await page.getByRole("checkbox", { name: "Sélectionner tous les contacts de la page", exact: true }).click();
    await expect(page.getByText("50 contacts sélectionnés")).toBeVisible();
    await page.getByRole("button", { name: "Sélectionner les 70 contacts qui correspondent au filtre" }).click();
    await expect(page.getByText("70 contacts sélectionnés")).toBeVisible();
    await expect(page.getByRole("button", { name: "Exporter la sélection (70)" })).toBeVisible();

    await page.getByRole("button", { name: "Ajouter une étiquette" }).click();
    await page.getByRole("option", { name: "Chaud" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText("Ajouter l'étiquette Chaud à 70 contacts ?")).toBeVisible();
    await expect(dialog).toContainText("y compris ceux des autres pages");
    await dialog.getByRole("button", { name: "Ajouter l'étiquette" }).click();

    await expect(toast(page, "60 contacts modifiés, 10 déjà à jour")).toBeVisible();
    expect(await countTagLinks(email(), "Chaud")).toBe(70);
    // Les prospects (hors filtre) ne sont pas touchés
    expect(await contactHasTag(email(), "p1@example.test", "Chaud")).toBe(false);
  });

  test("ensemble modifié pendant la confirmation : échec propre, rien n'est écrit", async ({ page }) => {
    await page.goto("/contacts?type=client");
    await page.getByRole("checkbox", { name: "Sélectionner tous les contacts de la page", exact: true }).click();
    await page.getByRole("button", { name: "Sélectionner les 70 contacts qui correspondent au filtre" }).click();
    await page.getByRole("button", { name: "Ajouter une étiquette" }).click();
    await page.getByRole("option", { name: "Chaud" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText("Ajouter l'étiquette Chaud à 70 contacts ?")).toBeVisible();

    // Un nouveau client apparaît pendant que la confirmation est ouverte
    await seedContacts(email(), [{ email: "nouveau-client@example.test", type: "client", stage: "Nouveau" }]);
    await dialog.getByRole("button", { name: "Ajouter l'étiquette" }).click();

    await expect(
      toast(page, /La liste a changé : 71 contacts correspondent maintenant à ces filtres au lieu de 70/),
    ).toBeVisible();
    expect(await countTagLinks(email(), "Chaud")).toBe(0);
    await expect(dialog).toHaveCount(0);
    // La liste est rechargée avec le nouveau total et la sélection est vidée
    await expect(page.getByText("71 résultats sur 121 contacts", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Ajouter une étiquette" })).toHaveCount(0);
  });
});

test.describe("Actions groupées (épic 1.4)", () => {
  test.beforeEach(async () => {
    await seedBase();
  });

  test("ajouter une étiquette à la sélection : confirmation avec le nombre exact, toast, effet en base", async ({
    page,
  }) => {
    await page.goto("/contacts");
    await expect(page.getByRole("button", { name: "Ajouter une étiquette" })).toHaveCount(0);

    for (const name of ["Aïssatou Diallo", "Paul Durand", "Jean Martin"]) {
      await page.getByRole("checkbox", { name: `Sélectionner ${name}`, exact: true }).click();
    }
    await expect(page.getByText("3 contacts sélectionnés")).toBeVisible();

    // Annuler la confirmation ne modifie rien
    await page.getByRole("button", { name: "Ajouter une étiquette" }).click();
    await page.getByRole("option", { name: "Chaud" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText("Ajouter l'étiquette Chaud à 3 contacts ?")).toBeVisible();
    await dialog.getByRole("button", { name: "Annuler" }).click();
    await expect(dialog).toHaveCount(0);
    expect(await contactHasTag(email(), "paul@example.test", "Chaud")).toBe(false);

    await page.getByRole("button", { name: "Ajouter une étiquette" }).click();
    await page.getByRole("option", { name: "Chaud" }).click();
    await dialog.getByRole("button", { name: "Ajouter l'étiquette" }).click();

    await expect(toast(page, "1 contact modifié, 2 déjà à jour")).toBeVisible();
    expect(await contactHasTag(email(), "paul@example.test", "Chaud")).toBe(true);
    expect(await countTagLinks(email(), "Chaud")).toBe(5);
    // La sélection est vidée et la ligne de Paul affiche l'étiquette
    await expect(page.getByText("3 contacts sélectionnés")).toHaveCount(0);
    await expect(rows(page).filter({ hasText: "Paul Durand" })).toContainText("Chaud");
  });

  test("changer l'étape : une Activité par contact réellement modifié", async ({ page }) => {
    await page.goto("/contacts");
    for (const name of ["Aïssatou Diallo", "Paul Durand", "Jean Martin"]) {
      await page.getByRole("checkbox", { name: `Sélectionner ${name}`, exact: true }).click();
    }
    await page.getByRole("button", { name: "Changer l'étape" }).click();
    await page.getByRole("option", { name: "Contacté" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog.getByText("Passer 3 contacts à l'étape Contacté ?")).toBeVisible();
    await dialog.getByRole("button", { name: "Changer l'étape" }).click();

    // Jean est déjà « Contacté » : compté en « déjà à jour », sans Activité
    await expect(toast(page, "2 contacts modifiés, 1 déjà à jour")).toBeVisible();
    expect(await stageNameOf(email(), "aissatou@example.test")).toBe("Contacté");
    expect(await stageNameOf(email(), "paul@example.test")).toBe("Contacté");
    expect(await stageChangeActivities(email())).toEqual([
      { contactEmail: "aissatou@example.test", toStageName: "Contacté" },
      { contactEmail: "paul@example.test", toStageName: "Contacté" },
    ]);
  });

  test("un seul contact : aucune confirmation", async ({ page }) => {
    await page.goto("/contacts");
    await page.getByRole("checkbox", { name: "Sélectionner Marie Curie", exact: true }).click();
    await expect(page.getByText("1 contact sélectionné")).toBeVisible();
    await page.getByRole("button", { name: "Changer l'étape" }).click();
    await page.getByRole("option", { name: "Qualifié" }).click();

    await expect(toast(page, "1 contact modifié")).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    expect(await stageNameOf(email(), "marie@example.test")).toBe("Qualifié");
    expect(await stageChangeActivities(email())).toEqual([
      { contactEmail: "marie@example.test", toStageName: "Qualifié" },
    ]);
  });
});

test.describe("Export du résultat d'un filtre (épic 1.4)", () => {
  test.beforeEach(async () => {
    await seedBase();
  });

  test("« Exporter les N résultats » : seulement les contacts du filtre ; « Exporter la sélection » : seulement les cochés", async ({
    page,
  }) => {
    await page.goto("/contacts");
    await expect(page.getByRole("button", { name: "Exporter tout" })).toBeVisible();
    await toggleFacet(page, "Type", "Prospect");
    await expect(rows(page)).toHaveCount(4);

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Exporter les 4 résultats" }).click(),
    ]);
    const text = readFileSync(await download.path(), "utf8");
    expect(text.charCodeAt(0)).toBe(0xfeff);
    const lines = text.split("\r\n").filter(Boolean);
    expect(lines).toHaveLength(5); // en-tête + 4 prospects
    for (const mail of ["aissatou", "jean", "paul", "amelie"]) expect(text).toContain(`${mail}@example.test`);
    expect(text).not.toContain("marie@example.test");
    expect(text).not.toContain("zoe@example.test");

    // La sélection prime sur le filtre
    await page.getByRole("checkbox", { name: "Sélectionner Paul Durand", exact: true }).click();
    await page.getByRole("checkbox", { name: "Sélectionner Jean Martin", exact: true }).click();
    const [selection] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Exporter la sélection (2)" }).click(),
    ]);
    const selectionText = readFileSync(await selection.path(), "utf8");
    expect(selectionText.split("\r\n").filter(Boolean)).toHaveLength(3);
    expect(selectionText).toContain("paul@example.test");
    expect(selectionText).toContain("jean@example.test");
    expect(selectionText).not.toContain("aissatou@example.test");
    expect(selectionText).not.toContain("amelie@example.test");
  });
});

test.describe("Étiquettes, Paramètres (épic 1.4)", () => {
  test("créer, refuser un doublon, renommer, changer la couleur, supprimer avec annonce du nombre de contacts", async ({
    page,
  }) => {
    await seedBase();
    await page.goto("/parametres/etiquettes");

    // Création
    const nameField = page.getByLabel("Nom de l'étiquette", { exact: true });
    await nameField.fill("À relancer");
    await page.getByRole("button", { name: "Ajouter l'étiquette" }).click();
    await expect(toast(page, "Étiquette créée")).toBeVisible();
    await expect(page.getByLabel("Nom de l'étiquette À relancer", { exact: true })).toBeVisible();

    // Doublon insensible à la casse (autre étiquette personnalisée, puis étiquette par défaut)
    for (const duplicate of ["à RELANCER", "CHAUD"]) {
      await nameField.fill(duplicate);
      await page.getByRole("button", { name: "Ajouter l'étiquette" }).click();
      await expect(page.getByText("Une étiquette porte déjà ce nom")).toBeVisible();
    }
    await nameField.fill("");

    // Renommage
    await page.getByLabel("Nom de l'étiquette À relancer", { exact: true }).fill("A rappeler");
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(toast(page, "Étiquette mise à jour")).toBeVisible();
    const renamed = page.getByLabel("Nom de l'étiquette A rappeler", { exact: true });
    await expect(renamed).toHaveValue("A rappeler");

    // Renommer en un nom déjà pris : message français, rien n'est enregistré
    await renamed.fill("froid");
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText("Une étiquette porte déjà ce nom")).toBeVisible();
    await renamed.fill("A rappeler");

    // Couleur (Prune = #b55b9a)
    await page.getByRole("button", { name: "Couleur de l'étiquette A rappeler : changer" }).click();
    await page
      .getByRole("radiogroup", { name: "Couleur de l'étiquette A rappeler" })
      .getByRole("radio", { name: "Prune" })
      .click();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(toast(page, "Étiquette mise à jour")).toBeVisible();
    await page.reload();
    await expect(page.getByRole("button", { name: "Couleur de l'étiquette A rappeler : changer" })).toHaveCSS(
      "background-color",
      "rgb(181, 91, 154)",
    );

    // Suppression : le nombre de contacts concernés est annoncé, les contacts restent
    await tagFirstContacts(email(), "A rappeler", 2);
    await page.reload();
    await page.getByRole("button", { name: "Supprimer l'étiquette A rappeler" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("Elle sera retirée de 2 contacts. Les contacts ne sont pas supprimés.");
    await dialog.getByRole("button", { name: "Supprimer" }).click();
    await expect(toast(page, "Étiquette supprimée, retirée de 2 contacts")).toBeVisible();
    await expect(page.getByLabel("Nom de l'étiquette A rappeler", { exact: true })).toHaveCount(0);
    expect(await countContacts(email())).toBe(6);
    expect(await countTagLinks(email(), "A rappeler")).toBe(0);
    // La liste des contacts n'a rien perdu d'autre
    await page.goto("/contacts");
    await expect(rows(page)).toHaveCount(6);
  });

  test("lien « Voir les contacts » vers /contacts?tag=<id>", async ({ page }) => {
    await seedBase();
    const chaudId = await tagIdByName(email(), "Chaud");
    await page.goto("/parametres/etiquettes");
    const row = page
      .getByRole("listitem")
      .filter({ has: page.getByLabel("Nom de l'étiquette Chaud", { exact: true }) });
    await expect(row).toContainText("4 contacts");
    const link = row.getByRole("link", { name: "Voir les contacts" });
    await expect(link).toHaveAttribute("href", `/contacts?tag=${chaudId}`);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/contacts\\?tag=${chaudId}`));
    await expect(rows(page)).toHaveCount(4);
    expect((await names(page)).sort()).toEqual(["Amélie Poulain", "Aïssatou Diallo", "Jean Martin", "Zoé Zola"].sort());
    await expect(page.getByRole("button", { name: "Étiquette · 1", exact: true })).toBeVisible();
  });
});

test.describe("Rôles (épic 1.4)", () => {
  for (const role of ["viewer", "editor"] as const) {
    test(`${role} : Étiquettes en lecture seule`, async ({ page }) => {
      await seedBase();
      await setRole(email(), role);
      await page.goto("/parametres/etiquettes");
      await expect(
        page.getByText("Lecture seule : seul un administrateur peut modifier les étiquettes."),
      ).toBeVisible();
      await expect(page.getByRole("button", { name: "Ajouter l'étiquette" })).toHaveCount(0);
      await expect(page.getByRole("button", { name: /Supprimer l'étiquette/ })).toHaveCount(0);
      await expect(page.getByLabel("Nom de l'étiquette Chaud", { exact: true })).toBeDisabled();
    });
  }

  test("viewer : pas d'action groupée, export possible", async ({ page }) => {
    await seedBase();
    await setRole(email(), "viewer");
    await page.goto("/contacts");
    await page.getByRole("checkbox", { name: "Sélectionner Paul Durand", exact: true }).click();
    await expect(page.getByText("1 contact sélectionné")).toBeVisible();
    await expect(page.getByRole("button", { name: "Ajouter une étiquette" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Changer l'étape" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Exporter la sélection (1)" })).toBeVisible();
    // Les filtres restent utilisables en lecture seule
    await toggleFacet(page, "Type", "Client");
    await expect(rows(page)).toHaveCount(1);
  });

  test("editor : actions groupées visibles", async ({ page }) => {
    await seedBase();
    await setRole(email(), "editor");
    await page.goto("/contacts");
    await page.getByRole("checkbox", { name: "Sélectionner Paul Durand", exact: true }).click();
    await expect(page.getByRole("button", { name: "Ajouter une étiquette" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Changer l'étape" })).toBeVisible();
  });
});
