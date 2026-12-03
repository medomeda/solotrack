// Rendu des e-mails : échappement, liens, variable prénom, pied de page légal, en-têtes (aucun réseau).
import { describe, expect, it } from "vitest";

import { type RenderParams, renderCampaignEmail } from "@/server/email/render";
import { signUnsubscribeToken } from "@/server/email/unsubscribe-token";
import { type EmailContent, emailContentSchema, safeHttpUrl } from "@/server/schemas/email-content";

const token = signUnsubscribeToken({
  workspaceId: "11111111-1111-4111-8111-111111111111",
  contactId: "22222222-2222-4222-8222-222222222222",
  messageId: "33333333-3333-4333-8333-333333333333",
});

function content(blocks: unknown[], firstNameFallback = ""): EmailContent {
  return emailContentSchema.parse({ version: 1, firstNameFallback, blocks });
}
const params = (over: Partial<RenderParams> = {}): RenderParams => ({
  content: content([{ id: "b1", type: "heading", text: "Bonjour" }]),
  subject: "Salut {{prenom}}",
  previewText: "Aperçu",
  contact: { firstName: "Awa" },
  sender: { legalName: "BLM Consulting SAS", legalAddress: "1 rue de la Paix, 75002 Paris" },
  brand: { displayName: "BLM", color: "bleu", logoUrl: null },
  unsubscribeToken: token,
  consentSource: "Quiz : Talent",
  isTest: false,
  ...over,
});

/** Texte visible du HTML : commentaires et balises retirés, entités usuelles décodées, espaces réduites. */
function visibleText(html: string): string {
  return html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;|&#xA0;/g, " ")
    .replace(/\s+/g, " ");
}

describe("liens", () => {
  it.each([
    "javascript:alert(1)",
    "data:text/html,<b>x</b>",
    "mailto:a@b.fr",
    "ftp://x.fr",
    "//x.fr",
    "https://u:p@x.fr",
    "https://x.fr/a b",
    "pas une url",
  ])("refuse %s", (url) => {
    expect(safeHttpUrl(url)).toBeNull();
    expect(
      emailContentSchema.safeParse({
        version: 1,
        firstNameFallback: "",
        blocks: [{ id: "b", type: "button", label: "Ok", url }],
      }).success,
    ).toBe(false);
  });
  it("accepte http et https, refuse plus de 2000 caractères", () => {
    expect(safeHttpUrl("https://exemple.fr/page?x=1")).toBe("https://exemple.fr/page?x=1");
    expect(safeHttpUrl("http://exemple.fr")).not.toBeNull();
    expect(safeHttpUrl(`https://exemple.fr/${"a".repeat(2000)}`)).toBeNull();
  });
  it("au rendu, un lien non http(s) déjà stocké est ignoré (défense en profondeur)", async () => {
    const unsafe = {
      version: 1,
      firstNameFallback: "",
      blocks: [
        { id: "b1", type: "button", label: "Cliquer", url: "javascript:alert(1)" },
        {
          id: "b2",
          type: "text",
          items: [{ kind: "paragraph", spans: [{ text: "lien", href: "javascript:alert(2)" }] }],
        },
      ],
    } as unknown as EmailContent;
    const { html, text } = await renderCampaignEmail(params({ content: unsafe }));
    expect(html).not.toContain("javascript:");
    expect(text).not.toContain("javascript:");
    expect(html).toContain("lien");
  });
});

describe("contenu hostile", () => {
  it("le HTML saisi est échappé, jamais exécutable", async () => {
    const hostile = content([
      { id: "h", type: "heading", text: "<script>alert(1)</script>" },
      {
        id: "t",
        type: "text",
        items: [{ kind: "paragraph", spans: [{ text: '<img src=x onerror=alert(2)> & "guillemets"', bold: true }] }],
      },
      { id: "u", type: "button", label: "<b>x</b>", url: "https://exemple.fr" },
    ]);
    const { html } = await renderCampaignEmail(params({ content: hostile }));
    expect(html).not.toContain("<script>alert(1)");
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&lt;script&gt;");
    expect(html).toContain("&lt;img src=x");
    expect(html).not.toContain("<b>x</b>");
  });

  it("la mise en page refuse tout champ inconnu (aucun HTML libre accepté par le schéma)", () => {
    expect(
      emailContentSchema.safeParse({
        version: 1,
        firstNameFallback: "",
        blocks: [{ id: "x", type: "html", html: "<b>" }],
      }).success,
    ).toBe(false);
    expect(
      emailContentSchema.safeParse({
        version: 1,
        firstNameFallback: "",
        blocks: [{ id: "x", type: "divider", style: "x" }],
      }).success,
    ).toBe(false);
  });

  it("50 blocs au plus", () => {
    const blocks = Array.from({ length: 51 }, (_, i) => ({ id: `b${i}`, type: "divider" }));
    expect(emailContentSchema.safeParse({ version: 1, firstNameFallback: "", blocks }).success).toBe(false);
  });
});

describe("variable prénom", () => {
  const withVariable = content(
    [
      {
        id: "t",
        type: "text",
        items: [
          { kind: "paragraph", spans: [{ text: "Bonjour " }, { variable: "firstName" }, { text: ", bienvenue" }] },
        ],
      },
    ],
    "cher ami",
  );
  it("prénom du contact, sinon valeur de remplacement, sinon vide sans « Bonjour , »", async () => {
    expect((await renderCampaignEmail(params({ content: withVariable }))).text).toContain("Bonjour Awa, bienvenue");
    expect((await renderCampaignEmail(params({ content: withVariable, contact: { firstName: null } }))).text).toContain(
      "Bonjour cher ami, bienvenue",
    );
    const empty = content([
      {
        id: "t",
        type: "text",
        items: [
          { kind: "paragraph", spans: [{ text: "Bonjour " }, { variable: "firstName" }, { text: ", bienvenue" }] },
        ],
      },
    ]);
    const out = await renderCampaignEmail(params({ content: empty, contact: { firstName: null } }));
    expect(out.text).toContain("Bonjour, bienvenue");
    expect(out.text).not.toContain("Bonjour ,");
  });
  it("HTML : texte visible « Bonjour, » quand le prénom est vide (virgule ou point), « Bonjour Awa, » sinon", async () => {
    const greeting = (after: string) =>
      content([
        {
          id: "t",
          type: "text",
          items: [
            { kind: "paragraph", spans: [{ text: "Bonjour " }, { variable: "firstName" }, { text: after }] },
            { kind: "bullets", items: [[{ text: "Merci ", bold: true }, { variable: "firstName" }, { text: "." }]] },
          ],
        },
      ]);
    const empty = visibleText(
      (await renderCampaignEmail(params({ content: greeting(", bienvenue"), contact: { firstName: null } }))).html,
    );
    expect(empty).toContain("Bonjour, bienvenue");
    expect(empty).toContain("Merci.");
    expect(empty).not.toMatch(/Bonjour ,|Merci \./);

    const present = visibleText((await renderCampaignEmail(params({ content: greeting(", bienvenue") }))).html);
    expect(present).toContain("Bonjour Awa, bienvenue");
    expect(present).toContain("Merci Awa.");

    // Seuls la virgule et le point recollent : l'espace reste devant « ! » (typographie française)
    const exclamation = visibleText(
      (await renderCampaignEmail(params({ content: greeting(" !"), contact: { firstName: null } }))).html,
    );
    expect(exclamation).toContain("Bonjour !");
  });
  it("aucune variable brute dans la sortie ; objet résolu sans retour à la ligne", async () => {
    const out = await renderCampaignEmail(
      params({ content: withVariable, contact: { firstName: null }, subject: "Hello {{prenom}}" }),
    );
    for (const value of [out.html, out.text, out.subject]) {
      expect(value).not.toContain("{{");
      expect(value).not.toContain("firstName");
    }
    expect(out.subject).toBe("Hello cher ami");
    expect((await renderCampaignEmail(params({ contact: { firstName: "A\r\nB" } }))).subject).not.toMatch(/[\r\n]/);
  });
});

describe("pied de page légal et en-têtes", () => {
  it("toujours présent, même sans aucun bloc : identité, raison de la réception, lien de désinscription", async () => {
    const out = await renderCampaignEmail(params({ content: content([]) }));
    for (const value of [out.html, out.text]) {
      expect(value).toContain("BLM Consulting SAS");
      expect(value).toContain("1 rue de la Paix");
      expect(value).toContain("Quiz : Talent");
      expect(value).toContain("/desinscription/");
    }
    expect(out.html).toContain("Me désinscrire");
  });

  it("un contenu qui prétend le masquer ne le retire pas (l'e-mail de test aussi)", async () => {
    const tricky = content([
      { id: "t", type: "text", items: [{ kind: "paragraph", spans: [{ text: "display:none Me désinscrire" }] }] },
    ]);
    for (const isTest of [false, true]) {
      const out = await renderCampaignEmail(params({ content: tricky, isTest }));
      expect(out.html).toContain("/desinscription/");
      expect(out.text).toContain("Me désinscrire :");
    }
  });

  it("List-Unsubscribe (URL du POST un clic) et List-Unsubscribe-Post (RFC 8058)", async () => {
    const { headers } = await renderCampaignEmail(params());
    expect(headers["List-Unsubscribe"]).toMatch(/^<https?:\/\/[^>]+\/api\/public\/email\/unsubscribe\/[^>]+>$/);
    expect(headers["List-Unsubscribe-Post"]).toBe("List-Unsubscribe=One-Click");
    expect(Object.keys(headers).sort()).toEqual(["List-Unsubscribe", "List-Unsubscribe-Post"]);
  });

  it("test : objet préfixé « [TEST] » et mention, pied de page inclus", async () => {
    const out = await renderCampaignEmail(params({ isTest: true }));
    expect(out.subject).toBe("[TEST] Salut Awa");
    expect(out.html).toContain("E-mail de test");
    expect(out.html).toContain("BLM Consulting SAS");
  });

  it("logo : URL absolue publique, jamais d'adresse ni de jeton dans l'objet", async () => {
    const out = await renderCampaignEmail(
      params({
        content: content([{ id: "l", type: "logo" }]),
        brand: { displayName: "BLM", color: "prune", logoUrl: "http://localhost:3090/api/public/brand/ws/logo?v=1" },
      }),
    );
    expect(out.html).toContain("/api/public/brand/ws/logo?v=1");
    expect(out.subject).not.toContain(token);
  });
});
