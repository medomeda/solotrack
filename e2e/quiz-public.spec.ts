import { expect, type Page, test } from "@playwright/test";

import { AUTH_STATE_PATH, readCredentials, resetContacts, uniqueE2EEmail } from "./helpers";
import {
  captureDelaySecondsOf,
  closeServicesPool,
  contactFieldsOf,
  createPublishedQuizFor,
  type PublishedQuizSetup,
  quizActivityCountOf,
  quizCompletionOf,
  quizSubmissionsOf,
  quizTagNameOf,
  removeQuiz,
  resetPublicRateLimits,
} from "./quiz-db";
import { randomUUID } from "node:crypto";

// Mobile d'abord (PRD Phase 2 §2.4) : utilisable sur un écran de 360 px, sans défilement horizontal
test.use({ viewport: { width: 360, height: 780 } });

const SITUATION_FIELD = randomUUID();
const OBJECTIVE_FIELD = randomUUID();

/** Accueil → réponses (`a` ou `b` à chaque question) → bouton de la dernière question. */
async function answerAll(page: Page, quiz: PublishedQuizSetup, choice: "a" | "b", lastButton: string) {
  await page.getByRole("button", { name: "Commencer" }).click();
  for (const [index, question] of quiz.questions.entries()) {
    await expect(page.getByText(`Question ${index + 1} sur ${quiz.questions.length}`)).toBeVisible();
    await page.getByText(question.answers[choice], { exact: true }).click();
    const isLast = index === quiz.questions.length - 1;
    await page.getByRole("button", { name: isLast ? lastButton : "Suivant" }).click();
  }
}

async function expectNoHorizontalScroll(page: Page) {
  const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(scrollWidth).toBeLessThanOrEqual(360);
}

test.describe
  .serial("Quiz public (épic 2.1)", () => {
    // Avant le résultat (comportement d'origine) : prénom et téléphone facultatifs, un champ complémentaire obligatoire
    let quiz: PublishedQuizSetup;
    // Après le résultat, obligatoire : nom obligatoire, téléphone masqué, un champ complémentaire facultatif
    let lockedQuiz: PublishedQuizSetup;
    // Après le résultat, facultatif : « Non merci »
    let optionalQuiz: PublishedQuizSetup;
    // Mode « par plage de score » (ADR 006), scores possibles 3 à 10 : score affiché avant le résultat…
    let scoreQuiz: PublishedQuizSetup;
    // … affiché aussi quand la capture est obligatoire après le résultat (le score n'est jamais verrouillé)…
    let scoreLockedQuiz: PublishedQuizSetup;
    // … et jamais montré quand le coach ne l'a pas choisi
    let scoreHiddenQuiz: PublishedQuizSetup;
    // Renseignés seulement si la préparation a abouti (rien à supprimer sinon)
    const createdQuizIds: string[] = [];
    const respondentEmail = uniqueE2EEmail("repondante");
    const lockedRespondentEmail = uniqueE2EEmail("repondante-apres");
    const scoreRespondentEmail = uniqueE2EEmail("repondante-score");
    const scoreLockedRespondentEmail = uniqueE2EEmail("repondante-score-apres");

    test.beforeAll(async () => {
      const { email } = readCredentials();
      await resetContacts(email);
      await resetPublicRateLimits();
      const suffix = Date.now().toString(36);
      quiz = await createPublishedQuizFor(email, `Talent Impact E2E ${suffix}`, {
        fields: { firstName: "optional", lastName: "hidden", phone: "optional" },
        extraFields: [
          {
            id: SITUATION_FIELD,
            label: "Votre situation",
            required: true,
            type: "choice",
            options: ["Salariée", "Indépendante"],
          },
        ],
      });
      createdQuizIds.push(quiz.quizId);
      lockedQuiz = await createPublishedQuizFor(email, `Talent Suite E2E ${suffix}`, {
        mode: "after_result_required",
        fields: { firstName: "optional", lastName: "required", phone: "hidden" },
        extraFields: [{ id: OBJECTIVE_FIELD, label: "Votre objectif", required: false, type: "text" }],
        heardFrom: { enabled: false, options: [], allowOther: false },
      });
      createdQuizIds.push(lockedQuiz.quizId);
      optionalQuiz = await createPublishedQuizFor(email, `Talent Libre E2E ${suffix}`, {
        mode: "after_result_optional",
      });
      createdQuizIds.push(optionalQuiz.quizId);
      scoreQuiz = await createPublishedQuizFor(email, `Niveau Impact E2E ${suffix}`, {}, { showScore: true });
      createdQuizIds.push(scoreQuiz.quizId);
      scoreLockedQuiz = await createPublishedQuizFor(
        email,
        `Niveau Suite E2E ${suffix}`,
        {
          mode: "after_result_required",
          fields: { firstName: "optional", lastName: "hidden", phone: "hidden" },
          extraFields: [],
          heardFrom: { enabled: false, options: [], allowOther: false },
        },
        { showScore: true },
      );
      createdQuizIds.push(scoreLockedQuiz.quizId);
      scoreHiddenQuiz = await createPublishedQuizFor(
        email,
        `Niveau Discret E2E ${suffix}`,
        { mode: "after_result_optional" },
        { showScore: false },
      );
      createdQuizIds.push(scoreHiddenQuiz.quizId);
      await closeServicesPool();
    });

    test.afterAll(async () => {
      for (const quizId of createdQuizIds) await removeQuiz(quizId);
    });

    test("passer le quiz jusqu'au résultat, avec un rechargement en cours de route", async ({ page }) => {
      const response = await page.goto(`/q/${quiz.slug}?utm_source=facebook&utm_campaign=rentree`);
      expect(response?.status()).toBe(200);
      await expect(page).toHaveTitle(new RegExp(quiz.title));
      await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);

      // Accueil aux couleurs du profil de marque
      await expect(page.getByText("Atelier E2E")).toBeVisible();
      await expect(page.getByRole("heading", { level: 1, name: quiz.title })).toBeVisible();
      await page.getByRole("button", { name: "Commencer" }).click();

      // Question 1 : une réponse est obligatoire
      await expect(page.getByText("Question 1 sur 2")).toBeVisible();
      await page.getByRole("button", { name: "Suivant" }).click();
      await expect(page.getByRole("alert").filter({ hasText: "Choisissez une réponse" })).toBeVisible();
      await page.getByText(quiz.questions[0]?.answers.a ?? "", { exact: true }).click();
      await page.getByRole("button", { name: "Suivant" }).click();

      // Question 2, retour arrière puis retour
      await expect(page.getByText("Question 2 sur 2")).toBeVisible();
      await page.getByRole("button", { name: "Précédent" }).click();
      await expect(page.getByRole("radio", { name: quiz.questions[0]?.answers.a })).toBeChecked();
      await page.getByRole("button", { name: "Suivant" }).click();
      await page.getByText(quiz.questions[1]?.answers.a ?? "", { exact: true }).click();

      // Rechargement dans le même onglet : reprise à la bonne question, réponse conservée
      await page.reload();
      await expect(page.getByText("Question 2 sur 2")).toBeVisible();
      await expect(page.getByRole("radio", { name: quiz.questions[1]?.answers.a })).toBeChecked();
      await page.getByRole("button", { name: "Continuer" }).click();

      // Capture : consentement distinct, facultatif, décoché à l'ouverture ; champs configurés par le quiz
      await expect(page.getByRole("heading", { name: "Dernière étape avant votre profil" })).toBeVisible();
      const consent = page.getByRole("checkbox");
      await expect(consent).not.toBeChecked();
      await expect(page.getByLabel("Nom", { exact: true })).toHaveCount(0);
      await expect(page.getByLabel("Téléphone")).toBeVisible();
      await page.getByRole("button", { name: "Découvrir mon profil" }).click();
      await expect(page.getByText("Indiquez votre adresse e-mail pour découvrir votre profil.")).toBeVisible();
      await expect(page.getByText("Répondez à « Votre situation ».")).toBeVisible();
      await expect(page.getByText("Vous êtes Bâtisseuse")).toHaveCount(0);

      await page.getByLabel("Prénom").fill("Awa");
      await page.getByLabel("Adresse e-mail").fill(respondentEmail);
      await page.getByLabel("Téléphone").fill("12");
      await page.getByRole("combobox", { name: "Votre situation" }).click();
      await page.getByRole("option", { name: "Indépendante" }).click();
      await page.getByRole("button", { name: "Découvrir mon profil" }).click();
      await expect(page.getByText("Ce numéro de téléphone n'est pas valide.")).toBeVisible();
      // Saisies conservées après une erreur
      await expect(page.getByLabel("Adresse e-mail")).toHaveValue(respondentEmail);
      await page.getByLabel("Téléphone").fill("06 12 34 56 78");
      await page.getByRole("combobox", { name: "Comment nous avez-vous connu ?" }).click();
      await page.getByRole("option", { name: "Instagram" }).click();
      await consent.check();
      await page.getByRole("button", { name: "Découvrir mon profil" }).click();

      // Résultat (le navigateur patiente le délai minimal anti-robot avant l'envoi)
      await expect(page.getByRole("heading", { level: 1, name: "Vous êtes Bâtisseuse" })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText("Texte A")).toBeVisible();
      // Listes remplies affichées, liste vide absente
      await expect(page.getByRole("heading", { name: "Vos forces" })).toBeVisible();
      await expect(page.getByText("Rigueur")).toBeVisible();
      await expect(page.getByRole("heading", { name: "Nos recommandations" })).toBeVisible();
      await expect(page.getByRole("heading", { name: "Vos axes de progrès" })).toHaveCount(0);
      const cta = page.getByRole("link", { name: /Prendre rendez-vous/ });
      await expect(cta).toHaveAttribute("href", "https://example.com/rdv");
      await expect(cta).toHaveAttribute("target", "_blank");
      await expect(cta).toHaveAttribute("rel", "noopener noreferrer");

      await expectNoHorizontalScroll(page);

      // Le résultat reste affiché après un rechargement
      await page.reload();
      await expect(page.getByRole("heading", { level: 1, name: "Vous êtes Bâtisseuse" })).toBeVisible();

      // Écriture dans le CRM : Activité quiz_completed avec « connu par », UTM et consentement
      const completion = await quizCompletionOf(readCredentials().email, respondentEmail);
      expect(completion).not.toBeNull();
      expect(completion?.consentAt).not.toBeNull();
      expect(completion?.metadata).toMatchObject({
        quizTitle: quiz.title,
        profileName: "Bâtisseuse",
        heardFrom: "Instagram",
        utm: { source: "facebook", campaign: "rentree" },
        captureMode: "before_result",
        extraFields: [{ id: SITUATION_FIELD, label: "Votre situation", value: "Indépendante" }],
      });
      expect(await contactFieldsOf(readCredentials().email, respondentEmail)).toEqual({
        firstName: "Awa",
        lastName: null,
        phone: "06 12 34 56 78",
      });
    });

    test("après le résultat, obligatoire : titre et texte d'abord, la suite débloquée à l'envoi, avec rechargements", async ({
      page,
    }) => {
      await page.goto(`/q/${lockedQuiz.slug}`);
      await answerAll(page, lockedQuiz, "a", "Voir mon résultat");

      // Résultat partiel : titre et texte ; ni listes ni appel à l'action (non reçus par le navigateur)
      await expect(page.getByRole("heading", { level: 1, name: "Vous êtes Bâtisseuse" })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText("Texte A")).toBeVisible();
      await expect(page.getByText("Rigueur")).toHaveCount(0);
      await expect(page.getByRole("link", { name: /Prendre rendez-vous/ })).toHaveCount(0);
      const form = page.getByRole("form", { name: "Découvrez la suite de votre résultat" });
      await expect(form).toBeVisible();
      await expect(form.getByRole("button", { name: "Non merci" })).toHaveCount(0);
      await expect(form.getByLabel("Téléphone")).toHaveCount(0);
      await expectNoHorizontalScroll(page);

      // Rechargement entre le résultat et la capture : même résultat, formulaire toujours proposé
      await page.reload();
      await expect(page.getByRole("heading", { level: 1, name: "Vous êtes Bâtisseuse" })).toBeVisible();
      await expect(form).toBeVisible();
      expect(await quizSubmissionsOf(lockedQuiz.quizId)).toEqual([
        { status: "completed", isCaptured: false, answerCount: 2 },
      ]);
      expect(await quizActivityCountOf(lockedQuiz.quizId)).toBe(0);
      // Aucune coordonnée dans l'onglet, seulement l'identifiant de la participation
      const stored = await page.evaluate((key) => window.sessionStorage.getItem(key), `quiz:${lockedQuiz.slug}`);
      expect(stored).toMatch(/"submissionId":"[0-9a-f-]{36}"/);

      // Nom obligatoire : erreur en français, saisies conservées
      await form.getByLabel("Adresse e-mail").fill(lockedRespondentEmail);
      await form.getByRole("button", { name: "Voir la suite" }).click();
      await expect(form.getByText("Indiquez votre nom.")).toBeVisible();
      await expect(form.getByLabel("Adresse e-mail")).toHaveValue(lockedRespondentEmail);
      await form.getByLabel("Nom", { exact: true }).fill("Diallo");
      await form.getByLabel("Votre objectif").fill("Changer de métier");
      await form.getByRole("button", { name: "Voir la suite" }).click();

      // Suite débloquée : listes et appel à l'action
      await expect(page.getByText("Voici la suite de votre résultat.")).toBeVisible({ timeout: 15_000 });
      await expect(page.getByText("Rigueur")).toBeVisible();
      await expect(page.getByText("Planifiez")).toBeVisible();
      await expect(page.getByRole("link", { name: /Prendre rendez-vous/ })).toBeVisible();
      await expect(form).toHaveCount(0);
      await expectNoHorizontalScroll(page);

      // Rechargement après la capture : résultat complet, plus de formulaire
      await page.reload();
      await expect(page.getByText("Rigueur")).toBeVisible();
      await expect(page.getByRole("form")).toHaveCount(0);

      // Écriture dans le CRM à la capture, au moins 2 s après la fin (mesuré par la base)
      expect(await quizSubmissionsOf(lockedQuiz.quizId)).toEqual([
        { status: "completed", isCaptured: true, answerCount: 2 },
      ]);
      expect(await captureDelaySecondsOf(lockedQuiz.quizId)).toBeGreaterThanOrEqual(2);
      const completion = await quizCompletionOf(readCredentials().email, lockedRespondentEmail);
      expect(completion?.metadata).toMatchObject({
        quizTitle: lockedQuiz.title,
        profileName: "Bâtisseuse",
        captureMode: "after_result_required",
        extraFields: [{ id: OBJECTIVE_FIELD, label: "Votre objectif", value: "Changer de métier" }],
      });
      expect(await contactFieldsOf(readCredentials().email, lockedRespondentEmail)).toMatchObject({
        lastName: "Diallo",
      });
    });

    test("après le résultat, facultatif : résultat complet, « Non merci » sans contact créé", async ({ page }) => {
      await page.goto(`/q/${optionalQuiz.slug}`);
      await answerAll(page, optionalQuiz, "b", "Voir mon résultat");

      await expect(page.getByRole("heading", { level: 1, name: "Vous êtes Visionnaire" })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText("Créativité")).toBeVisible();
      await expect(page.getByText("Finir ce qui est commencé")).toBeVisible();
      const form = page.getByRole("form", { name: "Restons en contact" });
      await expect(form).toBeVisible();
      await expectNoHorizontalScroll(page);

      await form.getByRole("button", { name: "Non merci" }).click();
      await expect(form).toHaveCount(0);
      await expect(page.getByRole("status").filter({ hasText: "aucune coordonnée n'a été enregistrée" })).toBeFocused();

      // Le refus tient après un rechargement ; le résultat reste affiché
      await page.reload();
      await expect(page.getByRole("heading", { level: 1, name: "Vous êtes Visionnaire" })).toBeVisible();
      await expect(page.getByRole("form")).toHaveCount(0);

      // Quiz terminé, aucune capture, aucun contact ni Activité
      expect(await quizSubmissionsOf(optionalQuiz.quizId)).toEqual([
        { status: "completed", isCaptured: false, answerCount: 2 },
      ]);
      expect(await quizActivityCountOf(optionalQuiz.quizId)).toBe(0);
    });

    test("mode plages, score affiché : « Votre score 3 / 10 » avec le résultat, à 360 px, après rechargement", async ({
      page,
    }) => {
      await page.goto(`/q/${scoreQuiz.slug}`);
      await answerAll(page, scoreQuiz, "a", "Continuer");

      // Capture avant le résultat : aucun score avant l'envoi
      await expect(page.getByText("Votre score")).toHaveCount(0);
      await page.getByLabel("Adresse e-mail").fill(scoreRespondentEmail);
      await page.getByRole("combobox", { name: "Comment nous avez-vous connu ?" }).click();
      await page.getByRole("option", { name: "Instagram" }).click();
      await page.getByRole("button", { name: "Découvrir mon profil" }).click();

      await expect(page.getByRole("heading", { level: 1, name: "Vous êtes Bâtisseuse" })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText("Votre score", { exact: true })).toBeVisible();
      await expect(page.getByText("3 / 10", { exact: true })).toBeVisible();
      await expect(page.getByText("3 sur 10", { exact: true })).toBeAttached();
      await expect(page.getByText("Texte A")).toBeVisible();
      await expectNoHorizontalScroll(page);

      await page.reload();
      await expect(page.getByRole("heading", { level: 1, name: "Vous êtes Bâtisseuse" })).toBeVisible();
      await expect(page.getByText("3 / 10", { exact: true })).toBeVisible();

      // Captures pour la revue visuelle (QUIZ_SCREENSHOTS_DIR) : clair puis sombre
      const dir = process.env.QUIZ_SCREENSHOTS_DIR;
      if (dir) {
        for (const mode of ["light", "dark"] as const) {
          await page.context().addCookies([{ name: "theme_mode", value: mode, url: "http://localhost:3092" }]);
          await page.reload();
          await expect(page.getByText("3 / 10", { exact: true })).toBeVisible();
          await page.screenshot({ path: `${dir}/public-score-${mode}-360.png`, fullPage: true });
        }
      }
    });

    test("mode plages, capture obligatoire après le résultat : le score est visible avant et après l'envoi", async ({
      page,
    }) => {
      await page.goto(`/q/${scoreLockedQuiz.slug}`);
      await answerAll(page, scoreLockedQuiz, "b", "Voir mon résultat");

      // Résultat partiel (titre, texte) : le score l'accompagne, les listes restent verrouillées
      await expect(page.getByRole("heading", { level: 1, name: "Vous êtes Visionnaire" })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText("Votre score", { exact: true })).toBeVisible();
      await expect(page.getByText("10 / 10", { exact: true })).toBeVisible();
      await expect(page.getByText("Texte B")).toBeVisible();
      await expect(page.getByText("Finir ce qui est commencé")).toHaveCount(0);
      const form = page.getByRole("form", { name: "Découvrez la suite de votre résultat" });
      await expect(form).toBeVisible();
      await expectNoHorizontalScroll(page);

      // Après un rechargement, avant la capture : toujours le score
      await page.reload();
      await expect(page.getByText("10 / 10", { exact: true })).toBeVisible();

      await form.getByLabel("Adresse e-mail").fill(scoreLockedRespondentEmail);
      await form.getByRole("button", { name: "Voir la suite" }).click();
      await expect(page.getByText("Finir ce qui est commencé")).toBeVisible({ timeout: 15_000 });
      // Le résultat recalculé à la capture porte le même score
      await expect(page.getByText("10 / 10", { exact: true })).toBeVisible();
      await expectNoHorizontalScroll(page);
    });

    test("mode plages, score non affiché : le résultat ne montre aucun score", async ({ page }) => {
      await page.goto(`/q/${scoreHiddenQuiz.slug}`);
      await answerAll(page, scoreHiddenQuiz, "a", "Voir mon résultat");
      await expect(page.getByRole("heading", { level: 1, name: "Vous êtes Bâtisseuse" })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText("Votre score")).toHaveCount(0);
      await expect(page.getByText(/\d+ \/ \d+/)).toHaveCount(0);
      await expectNoHorizontalScroll(page);
    });

    test("route publique en HTTP réel : 405, 415, 403, 413 ; rafale de visites limitée (429)", async ({
      request,
      baseURL,
    }) => {
      const url = `/api/public/q/${quiz.slug}`;
      const headers = { origin: baseURL ?? "", "content-type": "application/json" };
      const visit = (sessionId: string) => ({ type: "visit", sessionId });
      const session = () => `s_e2e${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}`;

      expect((await request.get(url)).status()).toBe(405);
      expect(
        (await request.post(url, { headers: { ...headers, "content-type": "text/plain" }, data: "x" })).status(),
      ).toBe(415);
      expect(
        (
          await request.post(url, { headers: { ...headers, origin: "https://pirate.example" }, data: visit(session()) })
        ).status(),
      ).toBe(403);
      const big = await request.post(url, {
        headers,
        data: JSON.stringify({ ...visit(session()), referrer: "x".repeat(20_000) }),
      });
      expect(big.status()).toBe(413);
      expect(await big.json()).toEqual({ success: false, error: "Requête trop volumineuse" });

      try {
        await resetPublicRateLimits();
        const statuses: number[] = [];
        for (let i = 0; i < 61; i++) {
          statuses.push((await request.post(url, { headers, data: visit(session()) })).status());
        }
        expect(statuses.slice(0, 60).every((status) => status === 204)).toBe(true);
        expect(statuses[60]).toBe(429);
      } finally {
        await resetPublicRateLimits();
      }
    });

    test("adresse inconnue : « Ce quiz n'est pas disponible » (404), aucun contenu", async ({ page }) => {
      const response = await page.goto("/q/quiz-qui-n-existe-pas");
      expect(response?.status()).toBe(404);
      await expect(page.getByRole("heading", { name: "Ce quiz n'est pas disponible" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Commencer" })).toHaveCount(0);
    });

    test.describe("fiche de la répondante", () => {
      test.use({ storageState: AUTH_STATE_PATH, viewport: { width: 1280, height: 900 } });

      test("« Quiz complété : <quiz> — profil Bâtisseuse » se déplie sur les réponses", async ({ page }) => {
        const completion = await quizCompletionOf(readCredentials().email, respondentEmail);
        expect(completion).not.toBeNull();
        await page.goto(`/contacts/${completion?.contactId}`);
        const feed = page.getByRole("list", { name: "Fil d'activité" });
        await expect(feed.getByText(`Quiz complété : ${quiz.title} — profil Bâtisseuse`)).toBeVisible();
        await expect(feed.getByText("Contact créé")).toBeVisible();
        await expect(feed.getByText("Quiz", { exact: true })).toBeVisible();

        await feed.getByRole("button", { name: "Voir les 2 réponses" }).click();
        await expect(feed.getByText(quiz.questions[0]?.text ?? "")).toBeVisible();
        await expect(feed.getByText(quiz.questions[1]?.answers.a ?? "")).toBeVisible();
        await expect(feed.getByText("Connu par")).toBeVisible();
        await expect(feed.getByText("Instagram")).toBeVisible();
        await expect(feed.getByText("facebook", { exact: true })).toBeVisible();
        // Épic 2.5 : canal de ce passage dans le détail
        await expect(feed.getByText("Facebook · campagne rentree")).toBeVisible();
        // Refonte du 2026-11-29 : points par profil, champs complémentaires, moment de la capture
        await expect(feed.getByText("Points par profil")).toBeVisible();
        await expect(feed.getByText("2 points")).toBeVisible();
        await expect(feed.getByText("Votre situation")).toBeVisible();
        await expect(feed.getByText("Indépendante")).toBeVisible();
        await expect(feed.getByText("Avant le résultat", { exact: true })).toBeVisible();

        // Étiquette du profil visible sur la fiche
        const tagName = await quizTagNameOf(readCredentials().email, respondentEmail);
        expect(tagName).not.toBeNull();
        await expect(page.getByRole("list", { name: "Étiquettes du contact" }).getByText(tagName ?? "")).toBeVisible();
      });

      test("capture après le résultat : champ complémentaire et moment de la capture sur la fiche", async ({
        page,
      }) => {
        const completion = await quizCompletionOf(readCredentials().email, lockedRespondentEmail);
        expect(completion).not.toBeNull();
        await page.goto(`/contacts/${completion?.contactId}`);
        const feed = page.getByRole("list", { name: "Fil d'activité" });
        await expect(feed.getByText(`Quiz complété : ${lockedQuiz.title} — profil Bâtisseuse`)).toBeVisible();
        await feed.getByRole("button", { name: "Voir les 2 réponses" }).click();
        await expect(feed.getByText("Champs complémentaires")).toBeVisible();
        await expect(feed.getByText("Votre objectif")).toBeVisible();
        await expect(feed.getByText("Changer de métier")).toBeVisible();
        await expect(feed.getByText(/^Après le résultat \(formulaire obligatoire\), /)).toBeVisible();
        await expect(page.getByText("Diallo").first()).toBeVisible();
      });

      test("mode plages : « Score : 3 / 10 » sur la fiche, à la place des points par profil", async ({ page }) => {
        const completion = await quizCompletionOf(readCredentials().email, scoreRespondentEmail);
        expect(completion?.metadata).toMatchObject({ scoringMode: "ranges", totalScore: 3, maxScore: 10 });
        await page.goto(`/contacts/${completion?.contactId}`);
        const feed = page.getByRole("list", { name: "Fil d'activité" });
        await expect(feed.getByText(`Quiz complété : ${scoreQuiz.title} — profil Bâtisseuse`)).toBeVisible();
        await feed.getByRole("button", { name: "Voir les 2 réponses" }).click();
        await expect(feed.getByText("Score : 3 / 10")).toBeVisible();
        await expect(feed.getByText("Points par profil")).toHaveCount(0);
      });

      test("mode plages, capture obligatoire : « Score : 10 / 10 » sur la fiche", async ({ page }) => {
        const completion = await quizCompletionOf(readCredentials().email, scoreLockedRespondentEmail);
        expect(completion?.metadata).toMatchObject({ scoringMode: "ranges", totalScore: 10, maxScore: 10 });
        await page.goto(`/contacts/${completion?.contactId}`);
        const feed = page.getByRole("list", { name: "Fil d'activité" });
        await expect(feed.getByText(`Quiz complété : ${scoreLockedQuiz.title} — profil Visionnaire`)).toBeVisible();
        await feed.getByRole("button", { name: "Voir les 2 réponses" }).click();
        await expect(feed.getByText("Score : 10 / 10")).toBeVisible();
      });

      test("les statistiques du quiz comptent ce passage", async ({ page }) => {
        await page.goto(`/lead-magnets/quiz/${quiz.quizId}/statistiques`);
        await expect(page.getByText("Aucun passage pour le moment")).toHaveCount(0);
        await expect(page.getByText("Quiz terminés", { exact: true }).first()).toBeVisible();
        await expect(
          page.getByRole("list", { name: "Quiz terminés par profil" }).getByText("Bâtisseuse"),
        ).toBeVisible();
        await expect(page.getByRole("list", { name: "Visites par origine" }).getByText("facebook")).toBeVisible();
      });
    });
  });
