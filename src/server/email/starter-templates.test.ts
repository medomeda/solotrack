// Modèles de départ (ADR 008 §19, spec Phase 3 §12 bis.6) : pur, sans base. Un Modèle de départ invalide fait échouer
// la CI, jamais l'application.
import { describe, expect, it } from "vitest";

import { isPlaceholderUrl, placeholderIssues } from "@/lib/email-placeholders";
import { resolveSubject } from "@/lib/email-variables";
import { renderCampaignEmail } from "@/server/email/render";
import {
  getStarterTemplate,
  getStarterTemplates,
  isStarterKey,
  listStarterTemplateSummaries,
  STARTER_TEMPLATE_KEYS,
} from "@/server/email/starter-templates";
import { signUnsubscribeToken } from "@/server/email/unsubscribe-token";
import { campaignNameSchema } from "@/server/schemas/email-campaigns";
import {
  type EmailContent,
  emailContentSchema,
  emailPreviewTextSchema,
  emailSubjectSchema,
} from "@/server/schemas/email-content";
import { starterKeySchema } from "@/server/schemas/email-templates";

const starters = getStarterTemplates();
const token = signUnsubscribeToken({
  workspaceId: "11111111-1111-4111-8111-111111111111",
  contactId: "22222222-2222-4222-8222-222222222222",
  messageId: "33333333-3333-4333-8333-333333333333",
});

/** Toutes les URL du contenu (boutons et liens du texte). */
function urlsOf(content: EmailContent): string[] {
  const urls: string[] = [];
  for (const block of content.blocks) {
    if (block.type === "button") urls.push(block.url);
    if (block.type === "text") {
      for (const item of block.items) {
        const lines = item.kind === "paragraph" ? [item.spans] : item.items;
        for (const spans of lines) for (const span of spans) if ("href" in span && span.href) urls.push(span.href);
      }
    }
  }
  return urls;
}

/** Texte visible du HTML (balises retirées, espaces réduites), pour vérifier ce que lit le destinataire. */
const visibleText = (html: string) =>
  html
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\s+/g, " ");

describe("catalogue", () => {
  it("7 Modèles de départ, dans l'ordre des clés publiées", () => {
    expect(starters).toHaveLength(7);
    expect(starters.map((s) => s.key)).toEqual([...STARTER_TEMPLATE_KEYS]);
  });

  it("clés uniques, au format starter:<slug>, stables", () => {
    for (const key of STARTER_TEMPLATE_KEYS) expect(key).toMatch(/^starter:[a-z0-9-]+$/);
    expect(new Set(STARTER_TEMPLATE_KEYS).size).toBe(STARTER_TEMPLATE_KEYS.length);
    // Clés publiées : ne jamais les renommer (elles apparaissent dans les journaux)
    expect(STARTER_TEMPLATE_KEYS).toEqual([
      "starter:newsletter-mensuelle",
      "starter:bienvenue-quiz",
      "starter:invitation-atelier",
      "starter:relance-appel-decouverte",
      "starter:annonce-offre",
      "starter:temoignage-client",
      "starter:merci-apres-seance",
    ]);
  });

  it("noms uniques sans tenir compte de la casse", () => {
    const names = starters.map((s) => s.name.toLocaleLowerCase("fr"));
    expect(new Set(names).size).toBe(names.length);
  });

  it("lecture par clé, garde de type et schéma Zod de la clé", () => {
    expect(getStarterTemplate("starter:invitation-atelier")?.name).toBe("Invitation à un atelier");
    expect(isStarterKey("starter:annonce-offre")).toBe(true);
    expect(isStarterKey("starter:inconnu")).toBe(false);
    expect(isStarterKey(42)).toBe(false);
    expect(starterKeySchema.safeParse({ starterKey: "starter:bienvenue-quiz" }).success).toBe(true);
    for (const input of [{ starterKey: "starter:inconnu" }, { starterKey: "" }, {}, { starterKey: 1 }]) {
      expect(starterKeySchema.safeParse(input).success).toBe(false);
    }
  });

  it("constantes gelées en profondeur : jamais mutables par erreur", () => {
    const starter = starters[0];
    expect(Object.isFrozen(starters)).toBe(true);
    expect(Object.isFrozen(starter)).toBe(true);
    expect(Object.isFrozen(starter?.content.blocks)).toBe(true);
    expect(Object.isFrozen(starter?.content.blocks[0])).toBe(true);
  });

  it("résumé sûr pour le client : clé, nom, description, objet, types de blocs ; jamais le contenu", () => {
    const summaries = listStarterTemplateSummaries();
    expect(summaries).toHaveLength(7);
    for (const [index, summary] of summaries.entries()) {
      const starter = starters[index];
      expect(Object.keys(summary).sort()).toEqual(["blockTypes", "description", "key", "name", "subject"]);
      expect(summary).toEqual({
        key: starter?.key,
        name: starter?.name,
        description: starter?.description,
        subject: starter?.subject,
        blockTypes: starter?.content.blocks.map((b) => b.type),
      });
    }
    expect(summaries[0]?.blockTypes[0]).toBe("logo");
  });
});

describe.each(starters.map((starter) => [starter.key, starter] as const))("%s", (_, starter) => {
  it("passe les schémas des Campagnes (nom, objet, aperçu, contenu) sans modification", () => {
    expect(campaignNameSchema.parse(starter.name)).toBe(starter.name);
    expect(emailSubjectSchema.parse(starter.subject)).toBe(starter.subject);
    expect(emailPreviewTextSchema.parse(starter.previewText)).toBe(starter.previewText);
    expect(emailContentSchema.parse(starter.content)).toEqual(starter.content);
    expect(starter.description.length).toBeGreaterThan(0);
  });

  it("identifiants de blocs uniques et lisibles ; logo en tête ; prénom vide par défaut", () => {
    const ids = starter.content.blocks.map((b) => b.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z]{2}-\d+$/);
    expect(starter.content.blocks[0]?.type).toBe("logo");
    expect(starter.content.firstNameFallback).toBe("");
  });

  it("contient au moins l'emplacement [Votre prénom] : ne peut pas partir tel quel", () => {
    expect(placeholderIssues(starter).length).toBeGreaterThan(0);
    const contentIssue = placeholderIssues(starter).find((issue) => issue.zone === "content");
    expect(contentIssue?.message).toContain("emplacement");
    const lastBlock = starter.content.blocks.at(-1);
    const lastItem = lastBlock?.type === "text" ? lastBlock.items.at(-1) : undefined;
    expect(lastItem?.kind === "paragraph" && lastItem.spans).toEqual([{ text: "[Votre prénom]" }]);
  });

  it("toutes les URL sont des liens à remplacer : aucune adresse réelle inventée", () => {
    const urls = urlsOf(starter.content);
    expect(urls.length).toBeGreaterThan(0);
    for (const url of urls) {
      expect(isPlaceholderUrl(url)).toBe(true);
      expect(url).toMatch(/^https:\/\/lien-a-remplacer\.invalid\/[a-z-]+$/);
    }
  });

  it("objet sans prénom : ne commence pas par une ponctuation ; évite : ? !", () => {
    const subject = resolveSubject(starter.subject, null, "");
    expect(subject).not.toMatch(/^[\s,.;:!?–-]/);
    expect(subject).not.toMatch(/\s[,.]/);
    expect(subject).not.toContain("{{");
    expect(starter.subject).not.toMatch(/[:?!]/);
  });

  it.each([
    ["prénom présent", { firstName: "Awa" }],
    ["prénom absent", { firstName: null }],
  ])("se rend sans erreur (%s)", async (_, contact) => {
    const rendered = await renderCampaignEmail({
      content: starter.content,
      subject: starter.subject,
      previewText: starter.previewText,
      contact,
      sender: { legalName: "BLM Consulting SAS", legalAddress: "1 rue de la Paix, 75002 Paris" },
      brand: { displayName: "BLM", color: "bleu", logoUrl: null },
      unsubscribeToken: token,
      consentSource: null,
      isTest: true,
    });
    expect(rendered.html).toContain("<html");
    for (const output of [rendered.subject, rendered.html, rendered.text]) {
      expect(output).not.toContain("{{");
      expect(output).not.toContain("Bonjour ,");
    }
    expect(rendered.text).toContain(contact.firstName ? "Bonjour Awa," : "Bonjour,");
    const visible = visibleText(rendered.html);
    expect(visible).toContain("[Votre prénom]");
    expect(visible).not.toContain("Bonjour ,");
    expect(visible).toContain(contact.firstName ? "Bonjour Awa," : "Bonjour,");
  });
});
