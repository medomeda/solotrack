import { type APIRequestContext, test as base, expect, type Page } from "@playwright/test";

import { AUTH_STATE_PATH, readCredentials, resetContacts, uniqueE2EEmail } from "./helpers";
import { setRole, withPool, workspaceIdOf } from "./segmentation-db";

const test = base;
test.use({ storageState: AUTH_STATE_PATH });

test.beforeEach(async () => {
  const { email } = readCredentials();
  await resetContacts(email);
  await setRole(email, "admin");
});

test.afterAll(async () => {
  await setRole(readCredentials().email, "admin");
});

async function createByApi(
  request: APIRequestContext,
  data: { firstName?: string; lastName?: string; phone?: string } = {},
) {
  const email = uniqueE2EEmail("fil");
  const response = await request.post("/api/contacts", { data: { ...data, email } });
  expect(response.status()).toBe(201);
  const body = (await response.json()) as { data: { id: string } };
  return { id: body.data.id, email };
}

const feed = (page: Page) => page.getByRole("list", { name: "Fil d'activité" });

test.describe("Fil d'activité (épic 1.5)", () => {
  test("création : « Contact créé » et son origine apparaissent dans le fil", async ({ page, request }) => {
    const { id } = await createByApi(request, { firstName: "Awa", lastName: "Diallo" });
    await page.goto(`/contacts/${id}`);
    await expect(feed(page).getByText("Contact créé")).toBeVisible();
    await expect(feed(page).getByText("Via l'API")).toBeVisible();
    await expect(feed(page).getByText("Aujourd'hui")).toBeVisible();
  });

  test("changement d'étape : l'entrée « Étape : A → B » apparaît sans rechargement", async ({ page, request }) => {
    const { id } = await createByApi(request);
    await page.goto(`/contacts/${id}`);
    await expect(feed(page).getByText("Contact créé")).toBeVisible();
    await page.getByLabel("Étape", { exact: true }).click();
    await page.getByRole("option", { name: "Qualifié" }).click();
    await expect(feed(page).getByText(/Étape : Nouveau → Qualifié/)).toBeVisible();
  });

  test("étiquette : ajout puis retrait tracés en direct", async ({ page, request }) => {
    const { id } = await createByApi(request);
    await page.goto(`/contacts/${id}`);
    await page.getByRole("button", { name: "Modifier les étiquettes" }).click();
    await page.getByRole("checkbox", { name: "Chaud" }).click();
    await expect(feed(page).getByText("Étiquette ajoutée : Chaud")).toBeVisible();
    await page.getByRole("checkbox", { name: "Chaud" }).click();
    await expect(feed(page).getByText("Étiquette retirée : Chaud")).toBeVisible();
    await page.keyboard.press("Escape");
    await page.reload();
    await expect(feed(page).getByText("Étiquette ajoutée : Chaud")).toBeVisible();
  });

  test("note : visible avec son auteur, retours à la ligne conservés, distincte du mémo", async ({ page, request }) => {
    const { id } = await createByApi(request);
    await page.goto(`/contacts/${id}`);
    const composer = page.getByLabel("Ajouter une note");
    await composer.fill("Premier échange\nÀ rappeler mardi");
    await page.getByRole("button", { name: "Ajouter la note" }).click();
    await expect(feed(page).getByText("Premier échange")).toBeVisible();
    await expect(feed(page).getByText(/Par Utilisateur E2E/)).toBeVisible();
    await expect(composer).toHaveValue("");
    // Le mémo permanent n'est pas touché
    await expect(page.getByLabel("Notes libres")).toHaveValue("");

    // Raccourci Ctrl+Entrée
    await composer.fill("Deuxième note au clavier");
    await composer.press("Control+Enter");
    await expect(feed(page).getByText("Deuxième note au clavier")).toBeVisible();

    await page.reload();
    await expect(feed(page).getByText("Premier échange")).toBeVisible();
    await expect(feed(page).getByText("Deuxième note au clavier")).toBeVisible();
  });

  test("note de séance : canevas proposé, libellé distinct dans le fil", async ({ page, request }) => {
    const { id } = await createByApi(request);
    await page.goto(`/contacts/${id}`);
    await page.getByRole("radio", { name: "Note de séance" }).click();
    const composer = page.getByLabel("Ajouter une note de séance");
    await expect(composer).toHaveValue(/Objectif de la séance :/);
    // Canevas laissé tel quel : rien à enregistrer
    await expect(page.getByRole("button", { name: "Enregistrer la séance" })).toBeDisabled();
    await composer.fill("Objectif de la séance : fixer ses tarifs\nProchaine étape : nouvelle grille");
    await page.getByRole("button", { name: "Enregistrer la séance" }).click();
    await expect(feed(page).getByText("Note de séance", { exact: true })).toBeVisible();
    await expect(feed(page).getByText(/fixer ses tarifs/)).toBeVisible();
    // Retour à la note libre : le canevas vierge est retiré
    await page.getByRole("radio", { name: "Note", exact: true }).click();
    await expect(page.getByLabel("Ajouter une note")).toHaveValue("");
  });

  test("WhatsApp : lien wa.me depuis le téléphone, absent sans numéro exploitable", async ({ page, request }) => {
    const withPhone = await createByApi(request, { phone: "06 01 02 03 04" });
    await page.goto(`/contacts/${withPhone.id}`);
    const link = page.getByRole("link", { name: /WhatsApp/ });
    await expect(link).toHaveAttribute("href", "https://wa.me/33601020304");
    await expect(link).toHaveAttribute("target", "_blank");

    const withoutPhone = await createByApi(request);
    await page.goto(`/contacts/${withoutPhone.id}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await expect(page.getByRole("link", { name: /WhatsApp/ })).toHaveCount(0);
  });

  test("note vide : bouton désactivé", async ({ page, request }) => {
    const { id } = await createByApi(request);
    await page.goto(`/contacts/${id}`);
    await expect(page.getByRole("button", { name: "Ajouter la note" })).toBeDisabled();
    await page.getByLabel("Ajouter une note").fill("   ");
    await expect(page.getByRole("button", { name: "Ajouter la note" })).toBeDisabled();
  });

  test("rôles : l'éditeur peut noter, le lecteur ne voit pas la saisie", async ({ page, request }) => {
    const { email } = readCredentials();
    const { id } = await createByApi(request);

    await setRole(email, "editor");
    await page.goto(`/contacts/${id}`);
    await expect(page.getByLabel("Ajouter une note")).toBeVisible();
    await page.getByLabel("Ajouter une note").fill("Note de l'éditeur");
    await page.getByRole("button", { name: "Ajouter la note" }).click();
    await expect(feed(page).getByText("Note de l'éditeur")).toBeVisible();

    await setRole(email, "viewer");
    await page.reload();
    await expect(feed(page).getByText("Note de l'éditeur")).toBeVisible();
    await expect(page.getByLabel("Ajouter une note")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Ajouter la note" })).toHaveCount(0);
  });

  test("pagination : 30 Activités par page, « Voir plus d'activités » charge la suite", async ({ page, request }) => {
    const { id } = await createByApi(request);
    const { email } = readCredentials();
    await withPool(async (pool) => {
      const ws = await workspaceIdOf(pool, email);
      await pool.query(
        `INSERT INTO interactions (workspace_id, contact_id, type, content, created_at)
         SELECT $1::uuid, $2::uuid, 'note', 'Note ' || lpad(n::text, 2, '0'), now() - (n * interval '1 hour')
         FROM generate_series(1, 40) AS n`,
        [ws, id],
      );
    });
    await page.goto(`/contacts/${id}`);
    // 30 premières Activités : « Contact créé » (la plus récente) puis Note 01 à Note 29
    await expect(feed(page).getByText(/^Note \d\d$/)).toHaveCount(29);
    await expect(feed(page).getByText("Note 40")).toHaveCount(0);
    await page.getByRole("button", { name: "Voir plus d'activités" }).click();
    await expect(feed(page).getByText("Note 40")).toBeVisible();
    await expect(feed(page).getByText(/^Note \d\d$/)).toHaveCount(40);
    await expect(page.getByRole("button", { name: "Voir plus d'activités" })).toHaveCount(0);
  });

  test("isolation : une note d'un autre workspace n'apparaît jamais, et sa fiche est introuvable", async ({
    page,
    request,
  }) => {
    const { id } = await createByApi(request);
    await withPool(async (pool) => {
      const other = await pool.query<{ id: string }>(
        `INSERT INTO organization (name, slug, created_at) VALUES ('Autre espace E2E', $1, now()) RETURNING id`,
        [`autre-${Date.now().toString(36)}`],
      );
      const orgId = other.rows[0]?.id;
      if (!orgId) throw new Error("Workspace étranger non créé");
      try {
        const contact = await pool.query<{ id: string }>(
          `INSERT INTO contacts (workspace_id, email) VALUES ($1, 'etranger@example.test') RETURNING id`,
          [orgId],
        );
        const foreignId = contact.rows[0]?.id;
        await pool.query(
          `INSERT INTO interactions (workspace_id, contact_id, type, content) VALUES ($1, $2, 'note', 'Secret étranger')`,
          [orgId, foreignId],
        );
        await page.goto(`/contacts/${id}`);
        await expect(feed(page).getByText("Contact créé")).toBeVisible();
        await expect(page.getByText("Secret étranger")).toHaveCount(0);
        await page.goto(`/contacts/${foreignId}`);
        await expect(page.getByText("Contact introuvable")).toBeVisible();
        await expect(page.getByText("Secret étranger")).toHaveCount(0);
      } finally {
        await pool.query(`DELETE FROM organization WHERE id = $1`, [orgId]);
      }
    });
  });
});
