import { expect, test } from "@playwright/test";

import { AUTH_STATE_PATH, readCredentials, resetContacts, uniqueE2EEmail } from "./helpers";

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

test.describe("POST /api/contacts (session de test)", () => {
  test.use({ storageState: AUTH_STATE_PATH });

  test.beforeEach(async () => {
    await resetContacts(readCredentials().email);
  });

  test("201 à la création puis 200 sans rien écraser", async ({ request }) => {
    const email = uniqueE2EEmail("api");

    const created = await request.post("/api/contacts", { data: { email, firstName: "Awa", lastName: "Diallo" } });
    expect(created.status()).toBe(201);
    const createdBody = (await created.json()) as { success: boolean; data: { id: string; created: boolean } };
    expect(createdBody).toMatchObject({ success: true, data: { created: true } });

    const again = await request.post("/api/contacts", {
      data: { email: email.toUpperCase(), firstName: "Autre", lastName: "Autre", phone: "0600000000" },
    });
    expect(again.status()).toBe(200);
    const againBody = (await again.json()) as { success: boolean; data: { id: string; created: boolean } };
    expect(againBody).toMatchObject({ success: true, data: { id: createdBody.data.id, created: false } });
  });

  test("le second appel ne modifie pas le prénom existant mais complète le téléphone vide", async ({
    page,
    request,
  }) => {
    const email = uniqueE2EEmail("api-fill");
    const created = await request.post("/api/contacts", { data: { email, firstName: "Awa" } });
    const { data } = (await created.json()) as { data: { id: string } };
    await request.post("/api/contacts", { data: { email, firstName: "Autre", phone: "0612345678" } });

    await page.goto(`/contacts/${data.id}`);
    await expect(page.getByRole("heading", { level: 1, name: "Awa" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Modifier Prénom" })).toHaveText("Awa");
    await expect(page.getByRole("button", { name: "Modifier Téléphone" })).toHaveText("0612345678");
  });

  test("400 : une clé workspaceId (ou inconnue) dans le corps est refusée", async ({ request }) => {
    const withWorkspace = await request.post("/api/contacts", {
      data: { email: uniqueE2EEmail("api-ws"), workspaceId: UNKNOWN_ID },
    });
    expect(withWorkspace.status()).toBe(400);
    expect(await withWorkspace.json()).toMatchObject({ success: false, code: "VALIDATION" });

    const unknownKey = await request.post("/api/contacts", {
      data: { email: uniqueE2EEmail("api-key"), role: "admin" },
    });
    expect(unknownKey.status()).toBe(400);
  });

  test("400 : e-mail invalide", async ({ request }) => {
    const response = await request.post("/api/contacts", { data: { email: "a@b" } });
    expect(response.status()).toBe(400);
    expect(await response.json()).toEqual({ success: false, error: "Données invalides", code: "VALIDATION" });
  });

  test("415 : text/plain refusé", async ({ request }) => {
    const response = await request.post("/api/contacts", {
      headers: { "content-type": "text/plain" },
      data: JSON.stringify({ email: uniqueE2EEmail("api-txt") }),
    });
    expect(response.status()).toBe(415);
  });

  test("405 avec Allow: POST pour GET", async ({ request }) => {
    const response = await request.get("/api/contacts");
    expect(response.status()).toBe(405);
    expect(response.headers().allow).toBe("POST");
  });
});

test.describe("POST /api/contacts (sans cookie)", () => {
  test("401 JSON et non une redirection", async ({ playwright, baseURL }) => {
    const anonymous = await playwright.request.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
    try {
      const response = await anonymous.post("/api/contacts", {
        data: { email: uniqueE2EEmail("api-anon") },
        maxRedirects: 0,
      });
      expect(response.status()).toBe(401);
      expect(response.headers()["content-type"]).toContain("application/json");
      expect(await response.json()).toMatchObject({ success: false, code: "UNAUTHORIZED" });

      // Même réponse pour une autre méthode : le proxy répond avant la route
      const get = await anonymous.get("/api/contacts", { maxRedirects: 0 });
      expect(get.status()).toBe(401);
    } finally {
      await anonymous.dispose();
    }
  });

  test("un cookie de session forgé n'est pas accepté par la route (401)", async ({ playwright, baseURL }) => {
    const forged = await playwright.request.newContext({
      baseURL,
      extraHTTPHeaders: { cookie: "better-auth.session_token=cookie-forge.signature-invalide" },
    });
    try {
      const response = await forged.post("/api/contacts", {
        data: { email: uniqueE2EEmail("api-forge") },
        maxRedirects: 0,
      });
      expect(response.status()).toBe(401);
      expect(await response.json()).toMatchObject({ success: false, code: "UNAUTHORIZED" });
    } finally {
      await forged.dispose();
    }
  });
});
