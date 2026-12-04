// Séquences automatisées (épic 3.1, sous-lot 3.1a), mode simulé (aucun réseau) : création par l'interface, activation
// bloquée tant qu'un e-mail est incomplet, inscription par l'ajout d'une Étiquette depuis la fiche, premier e-mail envoyé,
// sortie sans consentement, désinscription, pause, Étiquette déclencheur supprimée, rôles.
// L'exécution de la file est déclenchée comme pour les Campagnes (route planifiée, secret de .env).
import { test as base, expect, type Page } from "@playwright/test";

import { resetEmails, setConsent, setSender, unsubscribeTokenOf } from "./emails-db";
import { email, runDispatch } from "./emails-flow";
import { AUTH_STATE_PATH, resetContacts } from "./helpers";
import { seedContacts, setRole } from "./segmentation-db";
import {
  createTag,
  E2E_SEQUENCE_TAG_PREFIX,
  enrollmentOf,
  resetSequences,
  sequenceMessagesOf,
  sequenceStateOf,
} from "./sequences-db";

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

const TAG = `${E2E_SEQUENCE_TAG_PREFIX} Bienvenue`;
const SEQUENCE = "Bienvenue quiz E2E";
const ADA = "e2e-seq-ada@example.test";
const DAN = "e2e-seq-dan@example.test";

async function cleanUp() {
  await setRole(email(), "admin");
  await resetSequences(email());
  await resetEmails(email());
  await resetContacts(email());
}
test.beforeEach(async () => {
  await cleanUp();
  await setSender(email(), true);
});
test.afterEach(cleanUp);

const toast = (page: Page, text: string | RegExp) => page.locator("[data-sonner-toast]").filter({ hasText: text });
const feed = (page: Page) => page.getByRole("list", { name: "Fil d'activité" });
/** Entrées du fil (listes imbriquées par jour : on vise les éléments internes). */
const entries = (page: Page) => feed(page).getByRole("list").getByRole("listitem");

/** « Nouvelle séquence » depuis la liste ; renvoie l'identifiant de la Séquence créée (brouillon, un e-mail vide). */
async function createSequence(page: Page): Promise<string> {
  await page.goto("/emails/sequences");
  await page.getByRole("button", { name: "Nouvelle séquence" }).first().click();
  await expect(page).toHaveURL(/\/emails\/sequences\/[0-9a-f-]{36}$/);
  return page.url().match(/sequences\/([0-9a-f-]{36})/)?.[1] ?? "";
}

/** Remplit l'e-mail ouvert dans l'éditeur (attente en jours, objet, un bloc Titre) et attend l'enregistrement. */
async function fillStep(page: Page, opts: { delay?: number; subject: string; heading: string }) {
  if (opts.delay !== undefined) await page.getByLabel("Attente avant cet e-mail (jours)").fill(String(opts.delay));
  await page.getByLabel("Objet de l'e-mail").fill(opts.subject);
  await page.getByRole("button", { name: "Titre", exact: true }).click();
  await page.getByLabel("Texte du titre").fill(opts.heading);
  await expect(page.getByText(/Enregistré à/)).toBeVisible();
}

test.describe("Séquences (épic 3.1a)", () => {
  test("créer, activer, inscrire depuis la fiche, sortir sans consentement, désinscrire, mettre en pause, perdre le déclencheur", async ({
    page,
    request,
    browser,
  }) => {
    await createTag(email(), TAG);
    const [adaId, danId] = await seedContacts(email(), [
      { email: ADA, firstName: "Ada", lastName: "Lovelace" },
      { email: DAN, firstName: "Dan", lastName: "Inconnu" },
    ]);
    await setConsent(email(), ADA, "valid");
    await setConsent(email(), DAN, "unknown");

    // 1. Création : nom, déclencheur « Étiquette ajoutée », heure d'envoi lisible
    const sequenceId = await createSequence(page);
    const sequenceUrl = `/emails/sequences/${sequenceId}`;
    await page.getByRole("button", { name: "Renommer la Séquence" }).click();
    const rename = page.getByRole("dialog");
    await rename.getByLabel("Nom de la Séquence").fill(SEQUENCE);
    await rename.getByRole("button", { name: "Renommer" }).click();
    await expect(page.getByRole("heading", { level: 1, name: SEQUENCE })).toBeVisible();
    await expect(page.getByText("Envois à 9 h, heure de Paris")).toBeVisible();
    await page.getByLabel("Quand").click();
    await page.getByRole("option", { name: "Une Étiquette est ajoutée" }).click();
    await page.getByLabel("Étiquette", { exact: true }).click();
    await page.getByRole("option", { name: TAG }).click();
    await expect(toast(page, "Déclencheur enregistré")).toBeVisible();
    await expect(page.getByText(`Étiquette ajoutée : ${TAG}`)).toBeVisible();

    // 2. Trois e-mails : J0 (laissé vide pour l'instant), J2, puis 3 jours plus tard (J5)
    await page.getByRole("button", { name: "Ajouter un e-mail", exact: true }).click();
    await expect(page).toHaveURL(/\/e-mails\/[0-9a-f-]{36}$/);
    await fillStep(page, { delay: 2, subject: "Un conseil pour bien démarrer", heading: "Deux jours après" });
    await page.goto(sequenceUrl);
    await page.getByRole("button", { name: "Ajouter un e-mail", exact: true }).click();
    await expect(page).toHaveURL(/\/e-mails\/[0-9a-f-]{36}$/);
    await fillStep(page, { delay: 3, subject: "Prenons rendez-vous", heading: "Cinq jours après" });
    await page.goto(sequenceUrl);
    await expect(page.getByTestId("sequence-step")).toHaveCount(3);
    await expect(page.getByText("Immédiatement après l'inscription")).toBeVisible();
    await expect(page.getByText("Attendre 2 jours, envoi à 9 h")).toBeVisible();
    await expect(page.getByText("Attendre 3 jours, envoi à 9 h")).toBeVisible();
    // Vocabulaire : jamais « étape » dans l'interface des Séquences
    await expect(page.getByRole("main")).not.toContainText(/étape/i);

    // 3. Activation bloquée : l'e-mail 1 est vide ; « Corriger » mène au champ Objet
    await page.getByRole("button", { name: "Activer" }).click();
    const activation = page.getByRole("dialog", { name: "Activer la Séquence" });
    await expect(activation.getByText("E-mail 1 : l'objet est vide.")).toBeVisible();
    await expect(activation.getByText("E-mail 1 : ajoutez au moins un bloc de contenu.")).toBeVisible();
    await expect(activation.getByRole("button", { name: "Activer" })).toBeDisabled();
    await activation
      .getByRole("listitem")
      .filter({ hasText: "E-mail 1 : l'objet est vide." })
      .getByRole("link", { name: "Corriger" })
      .click();
    await expect(page).toHaveURL(/\/e-mails\/[0-9a-f-]{36}\?champ=subject$/);
    await expect(page.getByLabel("Objet de l'e-mail")).toBeFocused();
    await fillStep(page, { subject: "Bienvenue chez BLM", heading: "Merci pour votre inscription" });

    // 4. Activation : plus aucun problème bloquant
    await page.goto(sequenceUrl);
    await page.getByRole("button", { name: "Activer" }).click();
    const ready = page.getByRole("dialog", { name: "Activer la Séquence" });
    await expect(ready.getByText(/Tout est prêt/)).toBeVisible();
    await expect(ready.getByText(/après l'activation seront inscrits/)).toBeVisible();
    await ready.getByRole("button", { name: "Activer" }).click();
    await expect(toast(page, "Séquence activée")).toBeVisible();
    await expect(page.getByText("Active", { exact: true }).first()).toBeVisible();
    // Active = non modifiable (seul le nom change)
    await expect(page.getByText(/Séquence active : mettez-la en pause pour la modifier/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Ajouter un e-mail", exact: true })).toHaveCount(0);
    await expect(page.getByLabel("Quand")).toHaveCount(0);

    // 5. Ada (consentement valide) reçoit l'Étiquette depuis sa fiche : inscrite, premier e-mail envoyé (simulé)
    await page.goto(`/contacts/${adaId}`);
    await page.getByRole("button", { name: "Modifier les étiquettes" }).click();
    await page.getByRole("checkbox", { name: TAG }).click();
    await expect(feed(page).getByText(`Étiquette ajoutée : ${TAG}`)).toBeVisible();
    await page.keyboard.press("Escape");
    await runDispatch(request);
    await expect.poll(() => sequenceMessagesOf(email(), ADA, "sent"), { timeout: 20_000 }).toBe(1);
    expect(await enrollmentOf(email(), sequenceId, ADA)).toEqual({ status: "active", exitReason: null });
    await page.reload();
    await expect(feed(page).getByText(`Entrée dans la Séquence ${SEQUENCE}`)).toBeVisible();
    // Correctif : l'objet de l'e-mail est visible sur l'Activité « E-mail envoyé »
    const sent = entries(page).filter({ hasText: "E-mail envoyé" });
    await expect(sent).toContainText("Bienvenue chez BLM");
    await expect(sent.getByRole("link", { name: "Voir la Séquence" })).toHaveAttribute("href", sequenceUrl);
    await expect(
      entries(page)
        .filter({ hasText: `Entrée dans la Séquence ${SEQUENCE}` })
        .getByRole("link", { name: "Voir la Séquence" }),
    ).toHaveAttribute("href", sequenceUrl);

    // 6. Dan (consentement inconnu) : inscrit puis sorti « consentement inconnu », aucun message
    await page.goto(`/contacts/${danId}`);
    await page.getByRole("button", { name: "Modifier les étiquettes" }).click();
    await page.getByRole("checkbox", { name: TAG }).click();
    await expect(feed(page).getByText(`Étiquette ajoutée : ${TAG}`)).toBeVisible();
    await page.keyboard.press("Escape");
    await runDispatch(request);
    await expect
      .poll(() => enrollmentOf(email(), sequenceId, DAN), { timeout: 20_000 })
      .toEqual({ status: "exited", exitReason: "unknown_consent" });
    expect(await sequenceMessagesOf(email(), DAN)).toBe(0);
    await page.reload();
    await expect(feed(page).getByText(`Entrée dans la Séquence ${SEQUENCE}`)).toBeVisible();
    const exit = entries(page).filter({ hasText: `Sortie de la Séquence ${SEQUENCE}` });
    await expect(exit).toContainText("consentement inconnu");
    await expect(feed(page).getByText("E-mail envoyé")).toHaveCount(0);

    // 7. Décomptes sur le parcours et dans la liste
    await page.goto(sequenceUrl);
    const enrollments = page.getByTestId("sequence-enrollments");
    await expect(enrollments).toContainText("2 contacts inscrits");
    await expect(enrollments).toContainText(/Consentement inconnu\s*1/);
    await page.goto("/emails/sequences");
    await expect(page.getByRole("row").filter({ hasText: SEQUENCE })).toContainText("1 en cours");

    // 8. Désinscription depuis le lien du message simulé : Ada sort de la Séquence
    const token = await unsubscribeTokenOf(email(), ADA);
    expect(token).not.toBeNull();
    const context = await browser.newContext({ locale: "fr-FR" });
    const visitor = await context.newPage();
    await visitor.goto(`/desinscription/${token}`);
    await visitor.getByRole("button", { name: "Me désinscrire" }).click();
    await expect(visitor.getByRole("heading", { name: "Vous êtes désinscrit(e)" })).toBeVisible();
    await context.close();
    expect(await enrollmentOf(email(), sequenceId, ADA)).toEqual({ status: "exited", exitReason: "unsubscribed" });
    await page.goto(`/contacts/${adaId}`);
    await expect(entries(page).filter({ hasText: `Sortie de la Séquence ${SEQUENCE}` })).toContainText(
      "désinscription",
    );

    // 9. Pause : bandeau, puis la Séquence redevient modifiable
    await page.goto(sequenceUrl);
    await page.getByRole("button", { name: "Mettre en pause" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Mettre en pause" }).click();
    await expect(toast(page, "Séquence mise en pause")).toBeVisible();
    await expect(page.getByText(/Séquence en pause : personne n'est inscrit et aucun e-mail ne part/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Ajouter un e-mail", exact: true })).toBeVisible();
    await page.getByTestId("sequence-step").first().getByRole("link", { name: "Modifier" }).click();
    await expect(page.getByLabel("Objet de l'e-mail")).toBeEnabled();

    // 10. Réactivation, puis suppression de l'Étiquette déclencheur : le dialogue l'annonce, la Séquence passe en pause
    await page.goto(sequenceUrl);
    await page.getByRole("button", { name: "Réactiver" }).click();
    await page
      .getByRole("dialog", { name: "Réactiver la Séquence" })
      .getByRole("button", { name: "Réactiver" })
      .click();
    await expect(toast(page, "Séquence réactivée")).toBeVisible();
    await page.goto("/parametres/etiquettes");
    await page.getByRole("button", { name: `Supprimer l'étiquette ${TAG}` }).click();
    const tagDialog = page.getByRole("alertdialog");
    await expect(tagDialog).toContainText("1 Séquence déclenchée par cette Étiquette sera mise en pause");
    await tagDialog.getByRole("button", { name: "Supprimer" }).click();
    await expect(toast(page, /Séquence mise en pause/)).toBeVisible();
    expect(await sequenceStateOf(email(), sequenceId)).toEqual({ status: "paused", pausedReason: "trigger_deleted" });
    await page.goto(sequenceUrl);
    await expect(page.getByText("En pause : déclencheur supprimé").first()).toBeVisible();
    await expect(
      page.getByText(/L'Étiquette du déclencheur a été supprimée : la Séquence a été mise en pause/),
    ).toBeVisible();
    await expect(page.getByText("Étiquette supprimée", { exact: true }).first()).toBeVisible();
    // Réactivation impossible tant qu'un autre déclencheur n'est pas choisi
    await page.getByRole("button", { name: "Réactiver" }).click();
    const blocked = page.getByRole("dialog", { name: "Réactiver la Séquence" });
    await expect(
      blocked.getByText(/L'Étiquette du déclencheur a été supprimée : choisissez-en une autre/),
    ).toBeVisible();
    await expect(blocked.getByRole("button", { name: "Réactiver" })).toBeDisabled();
  });

  test("rôles : l'éditeur rédige sans pouvoir activer ; la lecture seule consulte sans aucune action", async ({
    page,
  }) => {
    await createTag(email(), TAG);
    await setRole(email(), "editor");
    const sequenceId = await createSequence(page);
    const sequenceUrl = `/emails/sequences/${sequenceId}`;
    await expect(page.getByLabel("Quand")).toBeVisible();
    await expect(page.getByRole("button", { name: "Ajouter un e-mail", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Activer" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Supprimer" })).toHaveCount(0);
    await page.getByTestId("sequence-step").first().getByRole("link", { name: "Modifier" }).click();
    await expect(page.getByLabel("Objet de l'e-mail")).toBeEnabled();
    await expect(page.getByRole("button", { name: "M'envoyer un test" })).toBeVisible();

    await setRole(email(), "viewer");
    await page.goto("/emails/sequences");
    await expect(page.getByRole("button", { name: "Nouvelle séquence" })).toHaveCount(0);
    await page.goto(sequenceUrl);
    await expect(page.getByText("Vous consultez cette Séquence en lecture seule.")).toBeVisible();
    for (const name of [
      "Activer",
      "Réactiver",
      "Mettre en pause",
      "Supprimer",
      "Ajouter un e-mail",
      "Insérer un e-mail ici",
      "M'envoyer un test",
    ]) {
      await expect(page.getByRole("button", { name })).toHaveCount(0);
    }
    await expect(page.getByRole("button", { name: "Renommer la Séquence" })).toHaveCount(0);
    await expect(page.getByLabel("Quand")).toHaveCount(0);
    await expect(page.getByRole("button", { name: /Autres actions sur l'e-mail/ })).toHaveCount(0);
    // Consultation : aperçu de l'e-mail possible, éditeur en lecture seule
    await page.getByTestId("sequence-step").first().getByRole("button", { name: "Aperçu" }).click();
    await expect(page.getByRole("dialog", { name: "Aperçu de l'e-mail 1" })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByTestId("sequence-step").first().getByRole("link", { name: "Ouvrir" }).click();
    await expect(page.getByText("Vous consultez cet e-mail en lecture seule.")).toBeVisible();
    await expect(page.getByLabel("Objet de l'e-mail")).toBeDisabled();
  });
});
