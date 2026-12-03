// Parcours communs des tests « Emails » : contacts de test, création d'une Campagne par l'interface, lancement, file d'envoi.
import { type APIRequestContext, expect, type Page } from "@playwright/test";

import { setConsent } from "./emails-db";
import { readCredentials } from "./helpers";
import { seedContacts } from "./segmentation-db";

export const email = () => readCredentials().email;

/** Six contacts : trois valides, un inconnu, un désinscrit, un injoignable. */
export const CONTACTS = {
  ada: "e2e-ada@example.test",
  bob: "e2e-bob@example.test",
  cleo: "e2e-cleo@example.test",
  dan: "e2e-dan@example.test",
  eve: "e2e-eve@example.test",
  fay: "e2e-fay@example.test",
} as const;

export async function seedEmailContacts(): Promise<void> {
  await seedContacts(email(), [
    { email: CONTACTS.ada, firstName: "Ada", lastName: "Lovelace" },
    { email: CONTACTS.bob, firstName: "Bob", lastName: "Martin" },
    { email: CONTACTS.cleo, firstName: null, lastName: "Dupont" },
    { email: CONTACTS.dan, firstName: "Dan", lastName: "Inconnu" },
    { email: CONTACTS.eve, firstName: "Eve", lastName: "Partie" },
    { email: CONTACTS.fay, firstName: "Fay", lastName: "Rebond" },
  ]);
  await setConsent(email(), CONTACTS.ada, "valid");
  await setConsent(email(), CONTACTS.bob, "valid");
  await setConsent(email(), CONTACTS.cleo, "valid");
  await setConsent(email(), CONTACTS.eve, "unsubscribed");
  await setConsent(email(), CONTACTS.fay, "unreachable");
}

/** Crée une Campagne par « Nouvelle campagne » et remplit objet et un titre ; reste sur l'éditeur (étape Contenu). */
export async function createCampaignDraft(page: Page, name: string, subject: string): Promise<string> {
  await page.goto("/emails");
  await page.getByRole("button", { name: "Nouvelle campagne" }).first().click();
  // S'il existe des Modèles, un choix s'ouvre : on part d'une page vierge
  const blank = page.getByRole("button", { name: "Partir d'une page vierge" });
  await expect(blank.or(page.getByLabel("Nom de la campagne"))).toBeVisible();
  if (await blank.isVisible()) await blank.click();
  await expect(page).toHaveURL(/\/emails\/campagnes\/[0-9a-f-]{36}/);
  const id = page.url().match(/campagnes\/([0-9a-f-]{36})/)?.[1] ?? "";
  await page.getByLabel("Nom de la campagne").fill(name);
  await page.getByLabel("Objet de l'e-mail").fill(subject);
  await page.getByRole("button", { name: "Titre", exact: true }).click();
  await page.getByLabel("Texte du titre").fill("Bonjour à toutes et à tous");
  await expect(page.getByText(/Enregistré à/)).toBeVisible();
  return id;
}

export async function chooseAllContacts(page: Page): Promise<void> {
  await stepTab(page, "Destinataires").click();
  await page.getByRole("radio", { name: /Tous les contacts éligibles/ }).click();
  await expect(page.getByTestId("recipient-count")).toBeVisible();
}

/** Lance une Campagne en brouillon (étape Envoi, case de confirmation) ; l'utilisateur doit être admin. */
export async function launchFromEnvoi(page: Page): Promise<void> {
  await stepTab(page, "Envoi").click();
  await page.getByLabel(/Je confirme l'envoi/).check();
  await page.getByRole("button", { name: /^Envoyer à / }).click();
  await expect(page.getByRole("heading", { name: "Avancement" })).toBeVisible();
}

/** Traite la file d'envoi comme le ferait la tâche planifiée (secret lu dans .env). */
export async function runDispatch(request: APIRequestContext): Promise<void> {
  try {
    process.loadEnvFile(".env");
  } catch {
    // Pas de .env (CI) : le secret vient de l'environnement
  }
  const secret = process.env.CRON_SECRET;
  if (!secret) throw new Error("CRON_SECRET absent de l'environnement");
  const response = await request.get("/api/cron/email-dispatch", { headers: { Authorization: `Bearer ${secret}` } });
  expect(response.status()).toBe(200);
}

/** Onglet d'étape de l'éditeur (le pied de page porte aussi des boutons « Destinataires » et « Envoi »). */
export function stepTab(page: Page, label: "Contenu" | "Destinataires" | "Envoi") {
  return page
    .getByRole("navigation", { name: "Étapes de la campagne" })
    .getByRole("button", { name: new RegExp(`^${label}`) });
}
