import { test as base, expect } from "@playwright/test";

import { AUTH_STATE_PATH, readCredentials, resetContacts, uniqueE2EEmail } from "./helpers";
import { readFileSync } from "node:fs";

// Aucun dialogue natif ne doit s'ouvrir pendant les parcours d'import et d'export.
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

// Les contacts créés vivent dans le workspace de l'utilisateur de test (base blm_test) : nettoyés avant ET après.
test.beforeEach(async () => {
  await resetContacts(readCredentials().email);
});
test.afterEach(async () => {
  await resetContacts(readCredentials().email);
});

function csvFile(name: string, content: string) {
  return { name, mimeType: "text/csv", buffer: Buffer.from(content, "utf8") };
}

test.describe("Import de contacts (I-01 à I-16)", () => {
  test("parcours complet : fichier, colonnes, aperçu (5 lignes), import, rapport et détail des erreurs téléchargeable", async ({
    page,
  }) => {
    const id = uniqueE2EEmail("imp").replace("@example.test", "");
    const rows = [
      "Prénom;Nom;E-mail;Téléphone",
      `Éloïse;Dupré;${id}-1@example.test;0600000001`,
      `Jean;Martin;${id}-2@example.test;`,
      `Doublon;Interne;${id.toUpperCase()}-1@EXAMPLE.TEST;`, // même adresse que la ligne 2, casse différente
      "Sans;Email;;",
      "Mauvais;Email;pas-un-email;",
      `Awa;Diallo;${id}-3@example.test;`,
      `Fin;De fichier;${id}-4@example.test;`,
    ];
    await page.goto("/contacts/import");
    await page.getByLabel("Fichier CSV à importer").setInputFiles(csvFile("contacts.csv", rows.join("\r\n")));

    // Colonnes détectées et reconnues automatiquement (I-01)
    await expect(page.getByText("contacts.csv")).toBeVisible();
    await page.getByRole("button", { name: "Voir l'aperçu" }).click();

    // Aperçu : exactement 5 lignes mappées (I-08)
    await expect(page.getByText("Éloïse")).toBeVisible();
    expect(await page.locator("table tbody tr").count()).toBe(5);
    await expect(page.getByText("Rejetées (e-mail absent ou invalide)")).toBeVisible();

    // Aucun contact n'existe tant qu'on n'a pas validé (I-08)
    await page.getByRole("button", { name: /^Importer \d+ contacts?$/ }).click();

    // Rapport : 4 créés, 1 doublon, 2 erreurs (7 lignes de données)
    await expect(page.getByText("Contacts créés", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Contacts créés", { exact: true }).locator("xpath=following-sibling::dd")).toHaveText(
      "4",
    );
    await expect(page.getByText("Doublons ignorés", { exact: true }).locator("xpath=following-sibling::dd")).toHaveText(
      "1",
    );
    await expect(page.getByText("Lignes en erreur", { exact: true }).locator("xpath=following-sibling::dd")).toHaveText(
      "2",
    );

    // Détail des erreurs téléchargeable : numéros de ligne du fichier d'origine (I-16)
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Télécharger le détail (CSV)" }).click(),
    ]);
    const path = await download.path();
    const text = readFileSync(path, "utf8");
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text).toContain("Ligne;Motif");
    expect(text).toMatch(/\r\n5;"?E-mail manquant/);
    expect(text).toMatch(/\r\n6;"?E-mail invalide/);

    // Les contacts sont bien dans la Liste
    await page.goto("/contacts");
    await expect(page.getByText("Éloïse Dupré")).toBeVisible();
  });

  test("fichier vide, en-têtes seuls ou binaire : message clair, aucun import (I-02)", async ({ page }) => {
    await page.goto("/contacts/import");
    const input = page.getByLabel("Fichier CSV à importer");
    await input.setInputFiles(csvFile("vide.csv", ""));
    await expect(page.getByText("Fichier non utilisable")).toBeVisible();
    await input.setInputFiles(csvFile("entetes.csv", "Prénom;Nom;E-mail"));
    await expect(page.getByText(/ne contient que la ligne d'en-têtes/)).toBeVisible();
    await input.setInputFiles({
      name: "image.png",
      mimeType: "image/png",
      buffer: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 1, 2]),
    });
    await expect(page.getByText(/n'est pas un fichier CSV lisible/)).toBeVisible();
  });

  test("impossible de poursuivre sans colonne E-mail (I-03)", async ({ page }) => {
    await page.goto("/contacts/import");
    await page.getByLabel("Fichier CSV à importer").setInputFiles(csvFile("x.csv", "Colonne A;Colonne B\r\na;b"));
    await expect(page.getByRole("button", { name: "Voir l'aperçu" })).toBeDisabled();
  });

  test("abandon à l'aperçu : aucun contact créé (I-09)", async ({ page }) => {
    await page.goto("/contacts/import");
    await page
      .getByLabel("Fichier CSV à importer")
      .setInputFiles(csvFile("a.csv", `E-mail\r\nabandon-${Date.now()}@example.test`));
    await page.getByRole("button", { name: "Voir l'aperçu" }).click();
    await page.getByRole("button", { name: "Modifier les colonnes" }).click();
    await page.goto("/contacts");
    await expect(page.getByText(/Aucun contact/i)).toBeVisible();
  });
});

test.describe("Export de contacts (I-23, I-25)", () => {
  test("exporter la sélection : seuls les contacts cochés, BOM, accents et formule neutralisée", async ({
    page,
    request,
  }) => {
    const mail = (label: string) => uniqueE2EEmail(label);
    const keep = mail("keep");
    const skip = mail("skip");
    for (const data of [
      { email: keep, firstName: "=Éloïse", lastName: "Dupré" },
      { email: skip, firstName: "Autre", lastName: "Contact" },
    ]) {
      expect((await request.post("/api/contacts", { data })).status()).toBe(201);
    }
    await page.goto("/contacts");
    await expect(page.getByRole("button", { name: "Exporter tout" })).toBeEnabled();
    await page.getByRole("checkbox", { name: /Sélectionner .*Dupré/ }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Exporter la sélection (1)" }).click(),
    ]);
    const text = readFileSync(await download.path(), "utf8");
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text).toContain("'=Éloïse");
    expect(text).toContain(keep);
    expect(text).not.toContain(skip);
  });
});
