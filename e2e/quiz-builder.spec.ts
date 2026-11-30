import { expect, type Locator, type Page, test } from "@playwright/test";

import { AUTH_STATE_PATH, readCredentials } from "./helpers";
import { E2E_TAG_PREFIX, resetQuizzes } from "./quiz-builder-db";
import { setRole } from "./segmentation-db";

test.use({ storageState: AUTH_STATE_PATH });

test.beforeEach(async () => {
  const { email } = readCredentials();
  await resetQuizzes(email);
  await setRole(email, "admin");
});

test.afterAll(async () => {
  const { email } = readCredentials();
  await resetQuizzes(email);
  await setRole(email, "admin");
});

/** En-tête du quiz (titre, statut), distinct de la barre supérieure du dashboard. */
const quizHeader = (page: Page) => page.locator("header").filter({ has: page.getByRole("heading", { level: 1 }) });

const stepNav = (page: Page) => page.getByRole("navigation", { name: "Constructeur du quiz" });

async function goToStep(page: Page, label: string) {
  await stepNav(page)
    .getByRole("button", { name: new RegExp(`^${label}`) })
    .click();
}

/** Attend la fin de l'enregistrement automatique (« Enregistré à hh:mm »). */
async function waitForSave(page: Page) {
  await expect(page.getByText(/^Enregistré à \d{2}:\d{2}$/)).toBeVisible({ timeout: 10_000 });
}

async function createQuiz(page: Page, title: string) {
  await page.goto("/lead-magnets/nouveau");
  await page.getByLabel("Titre du quiz").fill(title);
  await page.getByRole("button", { name: "Créer le quiz" }).click();
  await expect(page).toHaveURL(/\/lead-magnets\/quiz\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1, name: title })).toBeVisible();
}

test.describe("Constructeur de quiz (épic 2.1)", () => {
  test("liste vide, navigation réelle, choix du type", async ({ page }) => {
    await page.goto("/lead-magnets");
    await expect(page.getByRole("heading", { level: 1, name: "Lead magnets" })).toBeVisible();
    await expect(page.getByText("Aucun lead magnet pour le moment")).toBeVisible();
    const navLink = page.getByRole("link", { name: "Lead magnets", exact: true });
    await expect(navLink).toHaveAttribute("href", "/lead-magnets");
    await expect(navLink).not.toContainText("aperçu");

    await page.getByRole("link", { name: "Nouveau", exact: true }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Nouveau lead magnet" })).toBeVisible();
    await expect(page.getByRole("heading", { name: /Formulaire d'opt-in/ })).toContainText("bientôt");
  });

  test("construire, voir les problèmes, publier, modifier sans republier, republier, statistiques vides", async ({
    page,
  }) => {
    const title = `Talent Impact E2E ${Date.now().toString(36)}`;
    await createQuiz(page, title);
    await expect(page.getByLabel("Adresse publique")).toHaveValue(/^talent-impact-e2e-/);

    // Informations : enregistrement automatique
    await page.getByLabel("Texte d'introduction").fill("Découvrez votre profil en deux questions.");
    await waitForSave(page);

    // Publication : problèmes bloquants, chacun renvoie à son étape
    await goToStep(page, "Publication");
    const issues = page.getByRole("list", { name: "Problèmes bloquants" });
    await expect(issues).toContainText("Ajoutez au moins une question.");
    await expect(issues).toContainText("Ajoutez au moins un profil.");
    await expect(page.getByRole("button", { name: "Publier", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Corriger : Ajoutez au moins un profil." }).click();
    await expect(stepNav(page).getByRole("button", { name: /^Profils/ })).toHaveAttribute("aria-current", "step");
    await expect(page.getByRole("button", { name: "Ajouter un profil" })).toBeFocused();

    // Profils (avant les questions) : deux profils, suppression confirmée d'un troisième
    for (const [index, name] of ["Bâtisseuse", "Visionnaire", "À supprimer"].entries()) {
      await page.getByRole("button", { name: "Ajouter un profil" }).click();
      await page.getByLabel(`Nom du profil ${index + 1}`).fill(name);
    }
    await page.getByRole("button", { name: "Supprimer le profil À supprimer" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Supprimer le profil" }).click();
    await expect(page.getByLabel("Nom du profil 3")).toHaveCount(0);
    await page.getByLabel("Priorité du profil 2").fill("5");
    await expect(page.getByText("Aucun point attribué pour l'instant")).toBeVisible();

    // Questions : une question, deux réponses, points par profil (compteur et saisie directe)
    await goToStep(page, "Questions");
    await page.getByRole("button", { name: "Ajouter une question" }).click();
    await page.getByLabel("Question 1", { exact: true }).fill("Quand une idée vous vient, que faites-vous ?");
    await page.getByLabel("Texte de la réponse 1").fill("Je la note");
    await page.getByLabel("Texte de la réponse 2").fill("Je la lance");
    for (let click = 0; click < 3; click += 1) {
      await page.getByRole("button", { name: "Ajouter un point à Bâtisseuse (réponse 1)" }).click();
    }
    await expect(page.getByLabel("Points de la réponse 1 pour Bâtisseuse")).toHaveValue("3");
    await page.getByLabel("Points de la réponse 2 pour Visionnaire").fill("2");
    await page.getByRole("button", { name: "Ajouter un point à Bâtisseuse (réponse 2)" }).click();
    await expect(page.getByText("Total de la réponse : 3 points")).toHaveCount(2);
    // Potentiel : Bâtisseuse 3 au plus, Visionnaire 2 au plus (67 % du plus haut : non signalé)
    const potential = page.getByRole("list", { name: "Potentiel par profil" });
    await expect(potential).toContainText("3 points au plus");
    await expect(potential).toContainText("2 points au plus");
    await expect(potential).not.toContainText("Peu probable");

    // Résultats : une page par profil, Étiquette créée sur place, liste de forces
    await goToStep(page, "Résultats");
    for (const name of ["Bâtisseuse", "Visionnaire"]) {
      await page
        .getByRole("navigation", { name: "Profils du quiz" })
        .getByRole("button", { name: new RegExp(name) })
        .click();
      await page.getByLabel("Titre du résultat").fill(`Vous êtes une ${name}`);
      await page.getByLabel("Texte du résultat").fill(`Le profil ${name} transforme les idées en projets.`);
      await page.getByLabel("Étiquette posée sur la répondante").click();
      await page.getByRole("option", { name: "Créer une Étiquette…" }).click();
      await page.getByPlaceholder("Nom de la nouvelle Étiquette").fill(`${E2E_TAG_PREFIX} ${name}`);
      await page.getByRole("button", { name: "Créer l'Étiquette" }).click();
      await expect(page.getByLabel("Étiquette posée sur la répondante")).toContainText(`${E2E_TAG_PREFIX} ${name}`);
    }
    await page.getByRole("button", { name: "Ajouter une force" }).click();
    // Le champ ajouté reçoit le focus au rendu suivant (requestAnimationFrame) : attendre ce transfert avant de
    // remplir un autre champ, sinon le focus volé détourne la saisie (flaky observé : « Prendre rendez-vous » dans la force)
    await expect(page.getByLabel("Forces : élément 1")).toBeFocused();
    await page.getByLabel("Forces : élément 1").fill("Vous voyez loin");
    await page.getByLabel("Texte du bouton").fill("Prendre rendez-vous");
    await page.getByLabel("Lien du bouton").fill("javascript:alert(1)");
    await expect(page.getByText("Le lien doit commencer par http:// ou https://.")).toBeVisible();
    await page.getByLabel("Lien du bouton").fill("https://exemple.fr/rdv");

    // Capture : après le résultat (facultatif), téléphone obligatoire, un champ complémentaire
    await goToStep(page, "Capture");
    await page.getByRole("radio", { name: /Après le résultat, facultatif/ }).click();
    await expect(page.getByRole("radio", { name: /Après le résultat, facultatif/ })).toBeChecked();
    await page.getByRole("radio", { name: "Téléphone : obligatoire", exact: true }).click();
    await expect(page.getByText("Toujours demandé, obligatoire")).toBeVisible();
    await page.getByRole("button", { name: "Ajouter un champ" }).click();
    await waitForSave(page);

    // Un champ complémentaire sans libellé bloque la publication ; « Corriger » renvoie à ce champ précis
    await goToStep(page, "Publication");
    await page.getByRole("button", { name: "Corriger : Champ complémentaire 1 : saisissez son libellé." }).click();
    await expect(stepNav(page).getByRole("button", { name: /^Capture/ })).toHaveAttribute("aria-current", "step");
    await expect(page.getByLabel("Libellé", { exact: true })).toBeFocused();
    await page.getByLabel("Libellé", { exact: true }).fill("Votre activité");
    await page.getByLabel("Type de réponse").click();
    await page.getByRole("option", { name: "Liste de choix" }).click();
    await page.getByLabel("Champ 1, choix 1").fill("Coach");
    await page.getByLabel("Champ 1, choix 2").fill("Formatrice");

    // Aperçu mobile : cadre de téléphone, résultat puis formulaire avec « Non merci »
    const preview = page.getByRole("complementary", { name: "Aperçu" });
    await preview.getByRole("radio", { name: "Mobile" }).click();
    await expect(preview.getByText("Aperçu mobile (écran de 390 points)")).toBeVisible();
    await expect(preview).toContainText("Vous êtes une Visionnaire");
    await expect(preview).toContainText("Vous voyez loin");
    await expect(preview).toContainText("Votre activité");
    await expect(preview).toContainText("Non merci");
    await waitForSave(page);

    // Publication
    await goToStep(page, "Publication");
    await expect(page.getByText("Aucun problème bloquant : le quiz peut être publié.")).toBeVisible();
    await page.getByRole("button", { name: "Publier", exact: true }).click();
    await expect(page.getByText("Quiz publié : version 1 en ligne")).toBeVisible();
    await expect(quizHeader(page)).toContainText("Publié");
    const share = page.getByRole("list", { name: "Liens de partage" });
    await expect(share).toContainText("utm_source=facebook");
    await expect(share).toContainText("utm_source=whatsapp");
    await expect(share).toContainText("utm_medium=email");

    // Modifier sans republier : indicateur, adresse figée
    await goToStep(page, "Informations");
    await expect(page.getByLabel("Adresse publique")).toBeDisabled();
    await page.getByLabel("Texte d'introduction").fill("Découvrez votre profil en deux questions, sans compte.");
    await waitForSave(page);
    await expect(quizHeader(page).getByText("Modifications non publiées")).toBeVisible();

    // La liste signale aussi les modifications non publiées
    await page.goto("/lead-magnets");
    const row = page.getByRole("row", { name: new RegExp(title) });
    await expect(row).toContainText("Publié");
    await expect(row).toContainText("Modifications non publiées");

    // Republier
    await row.getByRole("link", { name: title }).click();
    await goToStep(page, "Publication");
    await page.getByRole("button", { name: "Republier" }).click();
    await expect(page.getByText("Quiz publié : version 2 en ligne")).toBeVisible();
    await expect(quizHeader(page).getByText("Modifications non publiées")).toHaveCount(0);

    // Statistiques vides avant le premier passage
    await stepNav(page).getByRole("link", { name: "Statistiques" }).click();
    await expect(page).toHaveURL(/\/statistiques$/);
    await expect(page.getByText("Aucun passage pour le moment")).toBeVisible();
  });

  test("mode par plage de score : points, répartition, trou corrigé, chevauchement signalé, score affiché, publication", async ({
    page,
  }) => {
    const title = `Niveau Impact E2E ${Date.now().toString(36)}`;
    await createQuiz(page, title);

    // Profils : le mode par défaut est « Points par profil » ; on passe au mode par plage de score
    await goToStep(page, "Profils");
    for (const [index, name] of ["Débutante", "Avancée"].entries()) {
      await page.getByRole("button", { name: "Ajouter un profil" }).click();
      await page.getByLabel(`Nom du profil ${index + 1}`).fill(name);
    }
    await expect(page.getByRole("radio", { name: /Points par profil/ })).toBeChecked();
    await expect(page.getByRole("list", { name: "Potentiel par profil" })).toBeVisible();
    await page.getByRole("radio", { name: /Par plage de score/ }).click();
    await expect(page.getByRole("radio", { name: /Par plage de score/ })).toBeChecked();
    await expect(page.getByText("Changer de mode ne supprime rien")).toBeVisible();
    // Le potentiel des profils laisse place au score possible
    await expect(page.getByRole("list", { name: "Potentiel par profil" })).toHaveCount(0);
    await expect(page.getByText("Score possible : aucun point pour l'instant")).toBeVisible();

    // Questions : un seul champ « Points au score global » par réponse (stepper et saisie directe)
    await goToStep(page, "Questions");
    await page.getByRole("button", { name: "Ajouter une question" }).click();
    await page.getByLabel("Question 1", { exact: true }).fill("Où en est votre activité ?");
    await page.getByLabel("Texte de la réponse 1").fill("Je démarre");
    await page.getByLabel("Texte de la réponse 2").fill("Je suis installée");
    await expect(page.getByLabel("Points de la réponse 1 pour Débutante")).toHaveCount(0);
    const score2 = page.getByLabel("Points au score global de la réponse 2", { exact: true });
    await score2.fill("9");
    await page.getByRole("button", { name: "Ajouter un point au score (réponse 2)" }).click();
    await expect(score2).toHaveValue("10");
    await expect(page.getByRole("button", { name: "Ajouter un point au score (réponse 2)" })).toBeDisabled();
    await page.getByRole("button", { name: "Retirer un point au score (réponse 2)" }).click();
    await expect(score2).toHaveValue("9");
    await page.getByRole("button", { name: "Ajouter un point au score (réponse 2)" }).click();
    await expect(page.getByText("Score possible : de 0 à 10 points")).toBeVisible();

    // Cibles de 44 px sur mobile
    await page.setViewportSize({ width: 375, height: 812 });
    const sizeOf = async (locator: Locator) => {
      const box = await locator.boundingBox();
      return Math.min(box?.width ?? 0, box?.height ?? 0);
    };
    for (const name of ["Ajouter un point au score (réponse 2)", "Retirer un point au score (réponse 2)"]) {
      await expect.poll(() => sizeOf(page.getByRole("button", { name }))).toBeGreaterThanOrEqual(44);
    }
    await expect.poll(async () => (await score2.boundingBox())?.height ?? 0).toBeGreaterThanOrEqual(44);
    await page.setViewportSize({ width: 1280, height: 900 });

    // Rien n'est perdu en basculant : points par profil saisis puis retour au mode par plage
    await goToStep(page, "Profils");
    await page.getByRole("radio", { name: /Points par profil/ }).click();
    await goToStep(page, "Questions");
    await expect(page.getByText(/vos points au score global .* sont conservés/)).toBeVisible();
    await expect(page.getByLabel("Points au score global de la réponse 2", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Ajouter un point à Débutante (réponse 1)" }).click();
    await goToStep(page, "Profils");
    await page.getByRole("radio", { name: /Par plage de score/ }).click();
    await goToStep(page, "Questions");
    await expect(page.getByText(/vos points par profil sont conservés/)).toBeVisible();
    await expect(page.getByLabel("Points au score global de la réponse 2", { exact: true })).toHaveValue("10");

    // Publication : la plage manquante bloque ; « Corriger » mène au champ « de » du profil
    await goToStep(page, "Publication");
    await page.getByRole("button", { name: "Corriger : Profil « Débutante » : définissez sa plage de score." }).click();
    await expect(stepNav(page).getByRole("button", { name: /^Résultats/ })).toHaveAttribute("aria-current", "step");
    await expect(page.getByLabel("Score minimum du profil Débutante")).toBeFocused();

    // Résultats : répartition automatique, barre et message de couverture
    await page.getByRole("button", { name: "Répartir automatiquement" }).click();
    await expect(page.getByLabel("Score minimum du profil Débutante")).toHaveValue("0");
    await expect(page.getByLabel("Score maximum du profil Débutante")).toHaveValue("5");
    await expect(page.getByLabel("Score minimum du profil Avancée")).toHaveValue("6");
    await expect(page.getByLabel("Score maximum du profil Avancée")).toHaveValue("10");
    await expect(page.getByText("Tous les scores de 0 à 10 mènent à un profil.")).toBeVisible();
    await expect(
      page.getByRole("img", { name: /^Scores possibles de 0 à 10\. Débutante : 0 à 5\. Avancée : 6 à 10/ }),
    ).toBeVisible();

    // Un trou (bloquant) : les scores 6 et 7 ne mènent plus nulle part
    await page.getByLabel("Score minimum du profil Avancée").fill("8");
    await expect(page.getByText(/Les scores 6 à 7 ne mènent à aucun profil/)).toBeVisible();
    await expect(page.getByText("Tous les scores de 0 à 10 mènent à un profil.")).toHaveCount(0);
    await expect(page.getByRole("img", { name: /trou de 6 à 7/ })).toBeVisible();
    await goToStep(page, "Publication");
    await page.getByRole("button", { name: /^Corriger : Les scores 6 à 7 ne mènent à aucun profil/ }).click();
    await expect(stepNav(page).getByRole("button", { name: /^Résultats/ })).toHaveAttribute("aria-current", "step");
    await expect(page.locator("#score-gap-6")).toBeFocused();
    await page.getByLabel("Score minimum du profil Avancée").fill("6");
    await expect(page.getByText("Tous les scores de 0 à 10 mènent à un profil.")).toBeVisible();

    // Pages de résultat de chaque profil (texte et Étiquette), puis affichage du score
    for (const name of ["Débutante", "Avancée"]) {
      await page
        .getByRole("navigation", { name: "Profils du quiz" })
        .getByRole("button", { name: new RegExp(name) })
        .click();
      await page.getByLabel("Titre du résultat").fill(`Vous êtes ${name}`);
      await page.getByLabel("Texte du résultat").fill(`Le profil ${name} correspond à votre niveau actuel.`);
      await page.getByLabel("Étiquette posée sur la répondante").click();
      await page.getByRole("option", { name: "Créer une Étiquette…" }).click();
      await page.getByPlaceholder("Nom de la nouvelle Étiquette").fill(`${E2E_TAG_PREFIX} niveau ${name}`);
      await page.getByRole("button", { name: "Créer l'Étiquette" }).click();
      await expect(page.getByLabel("Étiquette posée sur la répondante")).toContainText(name);
    }
    const preview = page.getByRole("complementary", { name: "Aperçu" });
    await expect(preview).not.toContainText("Votre score");
    await page.getByRole("checkbox", { name: "Afficher le score à la répondante" }).check();
    await expect(preview).toContainText("Votre score");
    await expect(preview.getByText(/^\d+ \/ 10$/)).toBeVisible();
    await preview.getByRole("radio", { name: "Mobile" }).click();
    await expect(preview.getByText("Aperçu mobile (écran de 390 points)")).toBeVisible();
    await expect(preview.getByText(/^\d+ \/ 10$/)).toBeVisible();

    // Un chevauchement n'est qu'un avertissement : publication possible, rappelée à l'étape Publication
    await page.getByLabel("Score maximum du profil Débutante").fill("7");
    await expect(page.getByText(/Les scores 6 à 7 sont couverts par plusieurs profils/)).toBeVisible();
    await expect(page.getByRole("img", { name: /Scores possibles/ })).toBeVisible();
    await waitForSave(page);
    await goToStep(page, "Publication");
    await expect(page.getByText("Aucun problème bloquant : le quiz peut être publié.")).toBeVisible();
    const warnings = page.getByRole("list", { name: "Avertissements" });
    await expect(warnings).toContainText("Les scores 6 à 7 sont couverts par plusieurs profils");
    await expect(page.getByRole("button", { name: "Publier", exact: true })).toBeEnabled();
    await warnings.getByRole("button", { name: /^Voir :/ }).click();
    await expect(stepNav(page).getByRole("button", { name: /^Résultats/ })).toHaveAttribute("aria-current", "step");
    await expect(page.locator("#score-overlap-6")).toBeFocused();
    await page.getByLabel("Score maximum du profil Débutante").fill("5");
    await expect(page.getByText(/sont couverts par plusieurs profils/)).toHaveCount(0);
    await waitForSave(page);

    // Publication
    await goToStep(page, "Publication");
    await expect(page.getByRole("list", { name: "Avertissements" })).toHaveCount(0);
    await page.getByRole("button", { name: "Publier", exact: true }).click();
    await expect(page.getByText("Quiz publié : version 1 en ligne")).toBeVisible();
    await expect(quizHeader(page)).toContainText("Publié");

    // Les réglages du mode survivent au rechargement
    await page.reload();
    await goToStep(page, "Résultats");
    await expect(page.getByLabel("Score maximum du profil Débutante")).toHaveValue("5");
    await expect(page.getByRole("checkbox", { name: "Afficher le score à la répondante" })).toBeChecked();
  });

  test("dupliquer, archiver, restaurer, supprimer avec l'impact annoncé", async ({ page }) => {
    const title = `Quiz cycle E2E ${Date.now().toString(36)}`;
    await createQuiz(page, title);
    await page.goto("/lead-magnets");

    const menu = (name: string) => page.getByRole("button", { name: `Actions sur ${name}`, exact: true });
    await menu(title).click();
    await page.getByRole("menuitem", { name: "Dupliquer" }).click();
    await expect(page.getByRole("heading", { level: 1, name: `${title} (copie)` })).toBeVisible();

    await page.goto("/lead-magnets");
    await menu(title).click();
    await page.getByRole("menuitem", { name: "Archiver" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Archiver" }).click();
    await expect(page.getByText("Quiz archivé")).toBeVisible();
    await expect(menu(title)).toHaveCount(0);

    await page.getByRole("link", { name: "Archivés" }).click();
    await expect(page).toHaveURL(/statut=archived$/);
    await menu(title).click();
    await page.getByRole("menuitem", { name: "Restaurer" }).click();
    await expect(page.getByText("Quiz restauré en brouillon")).toBeVisible();

    await page.goto("/lead-magnets");
    await menu(title).click();
    await page.getByRole("menuitem", { name: "Supprimer" }).click();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("0 quiz terminé, 0 démarrage, 0 visite");
    await expect(dialog).toContainText("Les contacts, leurs Étiquettes et leurs Activités sont conservés.");
    await dialog.getByRole("button", { name: "Supprimer définitivement" }).click();
    await expect(page.getByText("Quiz supprimé")).toBeVisible();
    await expect(menu(title)).toHaveCount(0);
    await expect(menu(`${title} (copie)`)).toBeVisible();
  });

  test("profil de marque : nom, couleur, logo, aperçu de l'en-tête", async ({ page }) => {
    await page.goto("/parametres/profil-de-marque");
    await expect(page.getByRole("heading", { level: 1, name: "Profil de marque" })).toBeVisible();
    await page.getByLabel("Nom affiché").fill("BLM Consulting E2E");
    await page.getByRole("radio", { name: "Prune" }).click();
    await expect(page.getByRole("radio", { name: "Prune" })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("button", { name: "Enregistrer" }).click();
    await expect(page.getByText("Profil de marque enregistré")).toBeVisible();

    // Logo : un SVG est refusé dès le navigateur, un PNG est accepté
    const input = page.locator("#brand-logo");
    await input.setInputFiles({ name: "logo.svg", mimeType: "image/svg+xml", buffer: Buffer.from("<svg/>") });
    await expect(page.getByText("Format non accepté : PNG, JPEG ou WebP.")).toBeVisible();
    const png = Buffer.from(
      "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
      "base64",
    );
    await input.setInputFiles({ name: "logo.png", mimeType: "image/png", buffer: png });
    await expect(page.getByText("Logo enregistré")).toBeVisible();
    await expect(page.getByRole("img", { name: "Logo actuel" })).toBeVisible();

    await page.reload();
    await expect(page.getByLabel("Nom affiché")).toHaveValue("BLM Consulting E2E");
    await expect(page.getByRole("radio", { name: "Prune" })).toHaveAttribute("aria-checked", "true");
    await expect(page.getByRole("img", { name: "Logo BLM Consulting E2E" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Profil de marque" })).toHaveAttribute(
      "href",
      "/parametres/profil-de-marque",
    );
  });

  test("lecture seule : aucune action d'écriture pour un viewer", async ({ page }) => {
    const title = `Quiz lecture E2E ${Date.now().toString(36)}`;
    await createQuiz(page, title);
    const builderUrl = page.url();
    await setRole(readCredentials().email, "viewer");

    await page.goto("/lead-magnets");
    await expect(page.getByRole("link", { name: "Nouveau", exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: `Actions sur ${title}`, exact: true }).click();
    await expect(page.getByRole("menuitem", { name: "Ouvrir" })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: "Dupliquer" })).toHaveCount(0);
    await expect(page.getByRole("menuitem", { name: "Supprimer" })).toHaveCount(0);
    await page.keyboard.press("Escape");

    await page.goto(builderUrl);
    await expect(
      page.getByText("Lecture seule : votre rôle permet de consulter ce quiz sans le modifier."),
    ).toBeVisible();
    await expect(page.getByLabel("Titre du quiz")).toBeDisabled();
    await goToStep(page, "Publication");
    await expect(page.getByRole("button", { name: "Publier", exact: true })).toHaveCount(0);

    await page.goto("/lead-magnets/nouveau");
    await expect(page).toHaveURL(/\/lead-magnets$/);

    await page.goto("/parametres/profil-de-marque");
    await expect(page.getByText("Seul un admin peut modifier le profil de marque.")).toBeVisible();
    await expect(page.getByLabel("Nom affiché")).toBeDisabled();
    await expect(page.getByRole("button", { name: "Enregistrer" })).toHaveCount(0);
  });
});

/**
 * Captures pour la revue visuelle (clair / sombre, bureau / mobile) : désactivées par défaut.
 * `QUIZ_SCREENSHOTS_DIR=<dossier> npx playwright test e2e/quiz-builder.spec.ts`
 */
test.describe("Captures du constructeur", () => {
  const dir = process.env.QUIZ_SCREENSHOTS_DIR;
  test.skip(!dir, "QUIZ_SCREENSHOTS_DIR non défini");

  test("écrans coach", async ({ page, context }) => {
    const title = "Talent Impact";
    await createQuiz(page, title);
    const builderUrl = page.url();
    await page.getByLabel("Texte d'introduction").fill("Découvrez en 2 minutes votre profil d'entrepreneuse.");
    await goToStep(page, "Profils");
    for (const [index, name] of ["Bâtisseuse", "Visionnaire", "Stratège"].entries()) {
      await page.getByRole("button", { name: "Ajouter un profil" }).click();
      await page.getByLabel(`Nom du profil ${index + 1}`).fill(name);
    }
    await goToStep(page, "Questions");
    await page.getByRole("button", { name: "Ajouter une question" }).click();
    await page.getByLabel("Question 1", { exact: true }).fill("Quand une idée vous vient, que faites-vous ?");
    await page.getByLabel("Texte de la réponse 1").fill("Je la note");
    await page.getByLabel("Points de la réponse 1 pour Bâtisseuse").fill("3");
    await page.getByLabel("Points de la réponse 1 pour Visionnaire").fill("1");
    await page.getByLabel("Texte de la réponse 2").fill("Je la lance");
    await page.getByLabel("Points de la réponse 2 pour Visionnaire").fill("4");
    await goToStep(page, "Résultats");
    await page
      .getByRole("navigation", { name: "Profils du quiz" })
      .getByRole("button", { name: /Bâtisseuse/ })
      .click();
    await page.getByLabel("Titre du résultat").fill("Vous êtes une Bâtisseuse");
    await page
      .getByLabel("Texte du résultat")
      .fill("Vous transformez les idées en projets concrets.\nVotre force : la constance.");
    await page.getByRole("button", { name: "Ajouter une force" }).click();
    await expect(page.getByLabel("Forces : élément 1")).toBeFocused();
    await page.getByLabel("Forces : élément 1").fill("Vous tenez vos engagements");
    await page.getByRole("button", { name: "Ajouter une recommandation" }).click();
    await expect(page.getByLabel("Recommandations : élément 1")).toBeFocused();
    await page.getByLabel("Recommandations : élément 1").fill("Bloquez une heure par semaine pour la stratégie");
    await page.getByLabel("Texte du bouton").fill("Prendre rendez-vous");
    await page.getByLabel("Lien du bouton").fill("https://exemple.fr/rdv");
    await goToStep(page, "Capture");
    await page.getByRole("radio", { name: /Après le résultat, pour débloquer/ }).click();
    await page.getByRole("radio", { name: "Nom : facultatif", exact: true }).click();
    await page.getByRole("button", { name: "Ajouter un champ" }).click();
    await page.getByLabel("Libellé", { exact: true }).fill("Votre activité");
    await waitForSave(page);

    for (const mode of ["light", "dark"] as const) {
      await context.addCookies([{ name: "theme_mode", value: mode, url: "http://localhost:3092" }]);
      for (const viewport of [
        { name: "bureau", width: 1440, height: 1000 },
        { name: "mobile", width: 375, height: 812 },
      ]) {
        await page.setViewportSize(viewport);
        for (const step of ["informations", "profils", "questions", "resultats", "capture", "publication"]) {
          await page.goto(`${builderUrl}?etape=${step}`);
          await expect(stepNav(page)).toBeVisible();
          await page.screenshot({ path: `${dir}/builder-${step}-${mode}-${viewport.name}.png`, fullPage: true });
        }
        // Aperçu dans le cadre de téléphone (étapes Questions et Capture)
        for (const step of ["questions", "capture"]) {
          await page.goto(`${builderUrl}?etape=${step}`);
          await expect(stepNav(page)).toBeVisible();
          const preview = page.getByRole("complementary", { name: "Aperçu" });
          await preview.getByRole("radio", { name: "Mobile" }).click();
          await preview.scrollIntoViewIfNeeded();
          await preview.screenshot({ path: `${dir}/apercu-telephone-${step}-${mode}-${viewport.name}.png` });
        }
        await page.goto("/lead-magnets");
        await expect(page.getByRole("heading", { level: 1, name: "Lead magnets" })).toBeVisible();
        await page.screenshot({ path: `${dir}/liste-${mode}-${viewport.name}.png`, fullPage: true });
        await page.goto("/lead-magnets/nouveau");
        await expect(page.getByRole("heading", { level: 1, name: "Nouveau lead magnet" })).toBeVisible();
        await page.screenshot({ path: `${dir}/nouveau-${mode}-${viewport.name}.png`, fullPage: true });
        await page.goto(`${builderUrl}/statistiques`);
        await expect(stepNav(page)).toBeVisible();
        await page.screenshot({ path: `${dir}/stats-${mode}-${viewport.name}.png`, fullPage: true });
        await page.goto("/parametres/profil-de-marque");
        await expect(page.getByRole("heading", { level: 1, name: "Profil de marque" })).toBeVisible();
        await page.screenshot({ path: `${dir}/marque-${mode}-${viewport.name}.png`, fullPage: true });
      }
    }
  });
  test("écrans du mode par plage de score", async ({ page, context }) => {
    await createQuiz(page, "Niveau Impact");
    const builderUrl = page.url();
    await goToStep(page, "Profils");
    for (const [index, name] of ["Débutante", "Intermédiaire", "Avancée"].entries()) {
      await page.getByRole("button", { name: "Ajouter un profil" }).click();
      await page.getByLabel(`Nom du profil ${index + 1}`).fill(name);
    }
    await page.getByRole("radio", { name: /Par plage de score/ }).click();
    await goToStep(page, "Questions");
    for (const [number, points] of [
      [1, [0, 3, 6]],
      [2, [1, 4, 8]],
    ] as const) {
      await page.getByRole("button", { name: "Ajouter une question" }).click();
      await page.getByLabel(`Question ${number}`, { exact: true }).fill(`Question d'évaluation ${number}`);
      for (const [index, value] of points.entries()) {
        if (index >= 2) await page.getByRole("button", { name: "Ajouter une réponse" }).click();
        await page.getByLabel(`Texte de la réponse ${index + 1}`).fill(`Réponse ${index + 1}`);
        await page.getByLabel(`Points au score global de la réponse ${index + 1}`, { exact: true }).fill(String(value));
      }
    }
    await goToStep(page, "Résultats");
    await page.getByRole("button", { name: "Répartir automatiquement" }).click();
    await page.getByLabel("Score minimum du profil Avancée").fill("11");
    await page.getByLabel("Score maximum du profil Débutante").fill("7");
    await page.getByRole("checkbox", { name: "Afficher le score à la répondante" }).check();
    await page.getByLabel("Titre du résultat").fill("Vous êtes Débutante");
    await page.getByLabel("Texte du résultat").fill("Vous démarrez : posez vos premières bases.");
    await waitForSave(page);

    for (const mode of ["light", "dark"] as const) {
      await context.addCookies([{ name: "theme_mode", value: mode, url: "http://localhost:3092" }]);
      for (const viewport of [
        { name: "bureau", width: 1440, height: 1000 },
        { name: "mobile", width: 375, height: 812 },
      ]) {
        await page.setViewportSize(viewport);
        for (const step of ["profils", "questions", "resultats", "publication"]) {
          await page.goto(`${builderUrl}?etape=${step}`);
          await expect(stepNav(page)).toBeVisible();
          await page.screenshot({ path: `${dir}/plages-${step}-${mode}-${viewport.name}.png`, fullPage: true });
        }
        for (const step of ["questions", "resultats"]) {
          await page.goto(`${builderUrl}?etape=${step}`);
          await expect(stepNav(page)).toBeVisible();
          const preview = page.getByRole("complementary", { name: "Aperçu" });
          await preview.getByRole("radio", { name: "Mobile" }).click();
          await preview.scrollIntoViewIfNeeded();
          await preview.screenshot({ path: `${dir}/plages-apercu-telephone-${step}-${mode}-${viewport.name}.png` });
        }
      }
    }
  });
});
