import { expect, test } from "@playwright/test";

import { AUTH_STATE_PATH, readCredentials, resetContacts, uniqueE2EEmail } from "./helpers";
import {
  closeServicesPool,
  createPublishedQuizFor,
  type PublishedQuizSetup,
  quizCompletionOf,
  quizTagNameOf,
  removeQuiz,
  resetPublicRateLimits,
} from "./quiz-db";

// Mobile d'abord (PRD Phase 2 §2.4) : utilisable sur un écran de 360 px, sans défilement horizontal
test.use({ viewport: { width: 360, height: 780 } });

test.describe
  .serial("Quiz public (épic 2.1)", () => {
    let quiz: PublishedQuizSetup;
    // Renseigné seulement si la préparation a abouti (rien à supprimer sinon)
    let createdQuizId: string | null = null;
    const respondentEmail = uniqueE2EEmail("repondante");

    test.beforeAll(async () => {
      const { email } = readCredentials();
      await resetContacts(email);
      await resetPublicRateLimits();
      quiz = await createPublishedQuizFor(email, `Talent Impact E2E ${Date.now().toString(36)}`);
      createdQuizId = quiz.quizId;
      await closeServicesPool();
    });

    test.afterAll(async () => {
      if (createdQuizId) await removeQuiz(createdQuizId);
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

      // Capture : consentement distinct, facultatif, décoché à l'ouverture
      await expect(page.getByRole("heading", { name: "Dernière étape avant votre profil" })).toBeVisible();
      const consent = page.getByRole("checkbox");
      await expect(consent).not.toBeChecked();
      await page.getByRole("button", { name: "Découvrir mon profil" }).click();
      await expect(page.getByText("Indiquez votre adresse e-mail pour découvrir votre profil.")).toBeVisible();
      await expect(page.getByText("Vous êtes Bâtisseuse")).toHaveCount(0);

      await page.getByLabel("Prénom").fill("Awa");
      await page.getByLabel("Adresse e-mail").fill(respondentEmail);
      await page.getByRole("combobox", { name: "Comment nous avez-vous connu ?" }).click();
      await page.getByRole("option", { name: "Instagram" }).click();
      await consent.check();
      await page.getByRole("button", { name: "Découvrir mon profil" }).click();

      // Résultat (le navigateur patiente le délai minimal anti-robot avant l'envoi)
      await expect(page.getByRole("heading", { level: 1, name: "Vous êtes Bâtisseuse" })).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByText("Texte A")).toBeVisible();
      const cta = page.getByRole("link", { name: /Prendre rendez-vous/ });
      await expect(cta).toHaveAttribute("href", "https://example.com/rdv");
      await expect(cta).toHaveAttribute("target", "_blank");
      await expect(cta).toHaveAttribute("rel", "noopener noreferrer");

      // Aucun défilement horizontal à 360 px
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(360);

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
      });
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
        await expect(feed.getByText("facebook")).toBeVisible();

        // Étiquette du profil visible sur la fiche
        const tagName = await quizTagNameOf(readCredentials().email, respondentEmail);
        expect(tagName).not.toBeNull();
        await expect(page.getByRole("list", { name: "Étiquettes du contact" }).getByText(tagName ?? "")).toBeVisible();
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
