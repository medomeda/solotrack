// Épic 2.5 — VRAIS passages publics de quiz (navigateur, sans session) puis lecture de l'attribution côté coach :
// colonnes « passage » (visites, démarrages, terminés, capturés), nouveaux contacts, fiche (Canal, fil), filtre de la
// Liste, « Origine du trafic » des statistiques d'un quiz. Complète `attribution.spec.ts` (données semées).
import { type Browser, expect, type Page, test } from "@playwright/test";

import { AUTH_STATE_PATH, readCredentials, resetContacts, uniqueE2EEmail } from "./helpers";
import {
  createPublishedQuizFor,
  type PublishedQuizSetup,
  quizCompletionOf,
  removeQuiz,
  resetPublicRateLimits,
} from "./quiz-db";
import { seedContacts, withPool } from "./segmentation-db";

type Traffic = {
  /** Paramètres d'adresse du lien (`utm_source=…`), sans « ? ». */
  query?: string;
  /** En-tête Referer de l'arrivée (site d'origine). */
  referer?: string;
  /** Réponse à « Comment nous avez-vous connu ? ». */
  heardFrom?: string;
  /** Ne va pas au bout : la visite seule est enregistrée. */
  isVisitOnly?: boolean;
};

const email = () => readCredentials().email;

/** Ouvre le quiz comme une répondante anonyme (contexte neuf : ni session ni stockage) et le passe jusqu'au résultat. */
async function passQuiz(browser: Browser, quiz: PublishedQuizSetup, contactEmail: string, traffic: Traffic = {}) {
  const context = await browser.newContext({ viewport: { width: 390, height: 800 }, locale: "fr-FR" });
  const page = await context.newPage();
  try {
    const visitSent = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/public/q/${quiz.slug}`) &&
        response.request().method() === "POST" &&
        response.request().postDataJSON()?.type === "visit",
    );
    const url = `/q/${quiz.slug}${traffic.query ? `?${traffic.query}` : ""}`;
    await page.goto(url, traffic.referer ? { referer: traffic.referer } : undefined);
    await visitSent;
    if (traffic.isVisitOnly) return;

    await page.getByRole("button", { name: "Commencer" }).click();
    for (const [index, question] of quiz.questions.entries()) {
      await expect(page.getByText(`Question ${index + 1} sur ${quiz.questions.length}`)).toBeVisible();
      await page.getByText(question.answers.a, { exact: true }).click();
      await page.getByRole("button", { name: index === quiz.questions.length - 1 ? "Continuer" : "Suivant" }).click();
    }
    await page.getByLabel("Adresse e-mail").fill(contactEmail);
    if (traffic.heardFrom) {
      await page.getByRole("combobox", { name: "Comment nous avez-vous connu ?" }).click();
      await page.getByRole("option", { name: traffic.heardFrom }).click();
    }
    await page.getByRole("button", { name: "Découvrir mon profil" }).click();
    // Le navigateur patiente le délai minimal anti-robot avant l'envoi
    await expect(page.getByRole("heading", { level: 1, name: "Vous êtes Bâtisseuse" })).toBeVisible({
      timeout: 20_000,
    });
  } finally {
    await context.close();
  }
}

const row = (page: Page, channel: string) => page.getByTestId(`attribution-row-${channel}`);
/** Lien vers la fiche d'un contact dans la Liste (l'e-mail y apparaît aussi en texte secondaire). */
const contactLink = (page: Page, contactEmail: string) => page.getByRole("link", { name: contactEmail });
/** Cellules d'une ligne du tableau, dans l'ordre : canal, visites, démarrages, terminés, capturés, nouveaux, clients, conversion. */
async function cells(page: Page, channel: string): Promise<string[]> {
  const texts = await row(page, channel).locator("td").allInnerTexts();
  return texts.slice(0, 8).map((text) => text.replace(/\s+/g, " ").trim());
}

test.describe
  .serial("Attribution : vrais passages de quiz (épic 2.5)", () => {
    let quizA: PublishedQuizSetup;
    let quizB: PublishedQuizSetup;
    const createdQuizIds: string[] = [];

    const e = {
      facebook: uniqueE2EEmail("attr-fb"),
      direct: uniqueE2EEmail("attr-direct"),
      referrer: uniqueE2EEmail("attr-referent"),
      declared: uniqueE2EEmail("attr-declare"),
      whatsapp: uniqueE2EEmail("attr-wa"),
      other: uniqueE2EEmail("attr-autre"),
      quizB: uniqueE2EEmail("attr-quizb"),
      imported: uniqueE2EEmail("attr-import"),
    };

    test.beforeAll(async ({ browser }) => {
      test.setTimeout(300_000);
      const owner = email();
      await resetContacts(owner);
      // Départ déterministe : aucune participation ni visite d'un quiz oublié
      await withPool(async (pool) => {
        await pool.query(
          `DELETE FROM quizzes WHERE workspace_id IN (SELECT m.organization_id FROM "member" m JOIN "user" u ON u.id = m.user_id WHERE u.email = $1)`,
          [owner],
        );
      });
      await resetPublicRateLimits();
      const suffix = Date.now().toString(36);
      quizA = await createPublishedQuizFor(owner, `Attribution A ${suffix}`);
      quizB = await createPublishedQuizFor(owner, `Attribution B ${suffix}`);
      createdQuizIds.push(quizA.quizId, quizB.quizId);
      // Le pool des services n'est PAS fermé ici : `quiz-public.spec.ts` (même processus de test) s'en sert ensuite
      // et le ferme lui-même (`db` reste lié au pool créé au chargement du module).

      // Contact importé (aucun canal), déjà client
      await seedContacts(owner, [
        { email: e.imported, firstName: "Ilona", lastName: "Import", type: "client", source: "Import CSV" },
      ]);

      // Quiz A : lien tracké Facebook (campagne avec espaces et accents), lien direct, référent Facebook,
      // « connu par » seul, WhatsApp, source inconnue, visite sans suite ; quiz B : source en majuscules
      await passQuiz(browser, quizA, e.facebook, {
        query: "utm_source=facebook&utm_medium=social&utm_campaign=Rentr%C3%A9e%20Test",
      });
      await passQuiz(browser, quizA, e.direct);
      await passQuiz(browser, quizA, e.referrer, { referer: "https://l.facebook.com/" });
      await passQuiz(browser, quizA, e.declared, { heardFrom: "Instagram" });
      await passQuiz(browser, quizA, e.whatsapp, { query: "utm_source=wa" });
      // Un contact existant (Facebook) repasse par WhatsApp : son canal ne bouge pas
      await passQuiz(browser, quizA, e.facebook, { query: "utm_source=whatsapp" });
      await passQuiz(browser, quizA, uniqueE2EEmail("attr-visite"), { query: "utm_source=tiktok", isVisitOnly: true });
      await passQuiz(browser, quizA, e.other, { query: "utm_source=blogxyz" });
      await passQuiz(browser, quizB, e.quizB, { query: "utm_source=FB" });

      // Le premier contact Facebook est devenu client
      await withPool(async (pool) => {
        await pool.query(
          `UPDATE contacts SET type = 'client' WHERE email = $2 AND workspace_id IN (
             SELECT m.organization_id FROM "member" m JOIN "user" u ON u.id = m.user_id WHERE u.email = $1)`,
          [owner, e.facebook],
        );
      });
    });

    test.afterAll(async () => {
      for (const quizId of createdQuizIds) await removeQuiz(quizId);
      await resetContacts(email());
      await resetPublicRateLimits();
    });

    test.describe("lecture par le coach", () => {
      test.use({ storageState: AUTH_STATE_PATH, viewport: { width: 1280, height: 900 } });

      test("page Attribution : passages par canal observé, nouveaux contacts par premier canal, clients", async ({
        page,
      }) => {
        await page.goto("/attribution");
        await expect(row(page, "total")).toBeVisible();

        // Facebook : P1 (UTM), référent l.facebook.com, quiz B (FB) ; 3 contacts nouveaux, dont 1 client
        expect(await cells(page, "facebook")).toEqual(["Facebook", "3", "3", "3", "3", "3", "1", "33,3 %"]);
        // Lien direct : sans UTM ni référent, dont la répondante qui a déclaré « Instagram » (passage observé = direct)
        expect(await cells(page, "direct")).toEqual(["Lien direct", "2", "2", "2", "2", "1", "0", "0 %"]);
        // WhatsApp : 2 passages (dont celui du contact Facebook qui repasse), 1 seul nouveau contact
        expect(await cells(page, "whatsapp")).toEqual(["WhatsApp", "2", "2", "2", "2", "1", "0", "0 %"]);
        // TikTok : visite sans suite, aucun contact
        expect(await cells(page, "tiktok")).toEqual(["TikTok", "1", "0", "0", "0", "0", "0", "—"]);
        // Source inconnue : « Autre », jamais une ligne par valeur
        expect(await cells(page, "other")).toEqual(["Autre", "1", "1", "1", "1", "1", "0", "0 %"]);
        // Canal déclaré : aucun passage observé, un nouveau contact
        expect(await cells(page, "instagram")).toEqual(["Instagram", "0", "0", "0", "0", "1", "0", "0 %"]);
        // Contact importé : Non attribué, passages sans objet
        expect(await cells(page, "none")).toEqual(["Non attribué", "—", "—", "—", "—", "1", "1", "100 %"]);
        // Total = somme des lignes
        expect(await cells(page, "total")).toEqual(["Total", "9", "8", "8", "8", "8", "2", "25 %"]);
        // Une valeur UTM inventée n'ajoute pas de ligne
        await expect(page.locator("tbody tr")).toHaveCount(7);
        // Le « Lien direct » n'est pas « Non attribué »
        await expect(page.getByText("blogxyz")).toHaveCount(0);
      });

      test("« Voir les contacts » : même compte que « Nouveaux contacts », et le filtre Canal de la Liste", async ({
        page,
      }) => {
        await page.goto("/attribution");
        await page.getByRole("link", { name: "Voir les contacts : Facebook" }).click();
        await expect(page).toHaveURL(/\/contacts\?channel=facebook&from=/);
        // Les 3 contacts dont le premier canal est Facebook ; ni le contact WhatsApp, ni celui qui a déclaré Instagram
        await expect(page.locator("tbody tr")).toHaveCount(3);
        await expect(contactLink(page, e.facebook)).toBeVisible();
        await expect(contactLink(page, e.referrer)).toBeVisible();
        await expect(contactLink(page, e.quizB)).toBeVisible();
        await expect(contactLink(page, e.whatsapp)).toHaveCount(0);

        // Filtre de la Liste : WhatsApp seul -> le nouveau contact WhatsApp, pas celui qui a repassé par WhatsApp
        await page.goto("/contacts?channel=whatsapp");
        await expect(page.locator("tbody tr")).toHaveCount(1);
        await expect(contactLink(page, e.whatsapp)).toBeVisible();
        await expect(contactLink(page, e.facebook)).toHaveCount(0);

        // Canal déclaré
        await page.goto("/contacts?channel=instagram");
        await expect(page.locator("tbody tr")).toHaveCount(1);
        await expect(contactLink(page, e.declared)).toBeVisible();

        // Combinaison avec le Type (le contact Facebook devenu client)
        await page.goto("/contacts?channel=facebook&type=client");
        await expect(page.locator("tbody tr")).toHaveCount(1);
        await expect(contactLink(page, e.facebook)).toBeVisible();
      });

      test("fiche : Canal figé après un second passage par un autre canal, les deux passages dans le fil", async ({
        page,
      }) => {
        const completion = await quizCompletionOf(email(), e.facebook);
        expect(completion).not.toBeNull();
        await page.goto(`/contacts/${completion?.contactId}`);
        // Canal et campagne du PREMIER passage (campagne normalisée : minuscules, sans accents, tirets)
        await expect(page.getByText("Facebook · campagne rentree-test")).toBeVisible();

        const feed = page.getByRole("list", { name: "Fil d'activité" });
        await expect(feed.getByText(/Quiz complété : Attribution A/)).toHaveCount(2);
        // Un seul « Contact créé » : le second passage n'a créé aucun doublon
        await expect(feed.getByText("Contact créé")).toHaveCount(1);
        const toggles = feed.getByRole("button", { name: /Voir les 2 réponses/ });
        await expect(toggles).toHaveCount(2);
        for (let index = 1; index >= 0; index--) await toggles.nth(index).click();
        // Canal de CHAQUE passage, daté dans le fil
        await expect(feed.getByText("Facebook · campagne rentree-test")).toBeVisible();
        await expect(feed.getByText("WhatsApp", { exact: true })).toBeVisible();
      });

      test("fiche : canal déclaré, référent, source inconnue, « Non attribué »", async ({ page }) => {
        const open = async (contactEmail: string) => {
          const completion = await quizCompletionOf(email(), contactEmail);
          expect(completion, contactEmail).not.toBeNull();
          await page.goto(`/contacts/${completion?.contactId}`);
        };
        await open(e.declared);
        await expect(page.getByText("Instagram (déclaré)", { exact: true })).toBeVisible();
        await open(e.referrer);
        await expect(page.getByText("Facebook", { exact: true }).first()).toBeVisible();
        await open(e.other);
        await expect(page.getByText("Autre", { exact: true }).first()).toBeVisible();
        await open(e.direct);
        await expect(page.getByText("Lien direct", { exact: true }).first()).toBeVisible();

        await page.goto(`/contacts?q=${encodeURIComponent(e.imported)}`);
        await page.getByRole("link", { name: /Ilona Import/ }).click();
        await expect(page.getByText("Non attribué", { exact: true })).toBeVisible();
      });

      test("statistiques d'un quiz : « Origine du trafic » par canal, somme des quiz = tableau Attribution", async ({
        page,
      }) => {
        const trafficOf = async (quiz: PublishedQuizSetup) => {
          await page.goto(`/lead-magnets/quiz/${quiz.quizId}/statistiques`);
          await expect(page.getByRole("heading", { name: "Origine du trafic" })).toBeVisible();
          // « Origine du trafic » est le dernier bloc de la page : tout ce qui suit son titre
          // biome-ignore lint/performance/useDomNodeTextContent: le texte RENDU (espaces entre les blocs) est voulu
          const text = (await page.locator("main").innerText()).replace(/\s+/g, " ");
          return text.slice(text.indexOf("Origine du trafic"));
        };
        const a = await trafficOf(quizA);
        // Quiz A : Facebook (UTM + référent), Lien direct (2 dont « connu par »), WhatsApp (2), TikTok (visite seule), Autre
        expect(a).toMatch(/Facebook 2 ?visites · 2 terminés · 2 capturés/);
        expect(a).toMatch(/Lien direct 2 ?visites · 2 terminés · 2 capturés/);
        expect(a).toMatch(/WhatsApp 2 ?visites · 2 terminés · 2 capturés/);
        expect(a).toMatch(/TikTok 1 ?visite · 0 terminé · 0 capturé/);
        expect(a).toMatch(/Autre 1 ?visite · 1 terminé · 1 capturé/);
        // « fb », « wa » et « l.facebook.com » ne sont jamais des lignes à part
        expect(a).not.toMatch(/\bwa\b|\bfb\b|l\.facebook\.com/i);

        const b = await trafficOf(quizB);
        // `FB` (majuscules) = Facebook
        expect(b).toMatch(/Facebook 1 ?visite · 1 terminé · 1 capturé/);
      });

      test("lecture seule : le viewer lit le même tableau", async ({ page }) => {
        await withPool(async (pool) => {
          await pool.query(
            `UPDATE "member" SET role = 'viewer' WHERE user_id = (SELECT id FROM "user" WHERE email = $1)`,
            [email()],
          );
        });
        try {
          await page.goto("/attribution");
          expect(await cells(page, "facebook")).toEqual(["Facebook", "3", "3", "3", "3", "3", "1", "33,3 %"]);
        } finally {
          await withPool(async (pool) => {
            await pool.query(
              `UPDATE "member" SET role = 'admin' WHERE user_id = (SELECT id FROM "user" WHERE email = $1)`,
              [email()],
            );
          });
        }
      });

      test("360 px : la page ne déborde pas, le tableau défile dans son cadre", async ({ page }) => {
        await page.setViewportSize({ width: 360, height: 780 });
        await page.goto("/attribution");
        await expect(row(page, "facebook")).toBeVisible();
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        expect(overflow).toBeLessThanOrEqual(0);
      });
    });
  });
