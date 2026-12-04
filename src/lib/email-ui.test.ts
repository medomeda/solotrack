import { describe, expect, it } from "vitest";

import { EMPTY_EMAIL_CONTENT } from "@/server/schemas/email-content";

import {
  campaignDisplayStatus,
  describeEmailError,
  describeSequenceError,
  draftIssues,
  filterCampaigns,
  parseCampaignFilter,
  parsePage,
  summarizeProgress,
} from "./email-ui";

const zero = {
  queued: 0,
  sending: 0,
  sent: 0,
  delivered: 0,
  bounced: 0,
  complained: 0,
  failed: 0,
  excluded: 0,
  skipped: 0,
  cancelled: 0,
};

describe("campaignDisplayStatus", () => {
  it("déduit « envoyée avec échecs »", () => {
    expect(campaignDisplayStatus({ status: "sent", hasFailures: true })).toBe("sent_with_failures");
    expect(campaignDisplayStatus({ status: "sent", hasFailures: false })).toBe("sent");
    expect(campaignDisplayStatus({ status: "sending", hasFailures: false })).toBe("sending");
    expect(campaignDisplayStatus({ status: "scheduled", hasFailures: false })).toBe("draft");
  });
  it("filtre la liste", () => {
    const list = [
      { status: "draft", hasFailures: false },
      { status: "sent", hasFailures: true },
    ];
    expect(filterCampaigns(list, "sent_with_failures")).toHaveLength(1);
    expect(filterCampaigns(list, "all")).toHaveLength(2);
    expect(parseCampaignFilter("n'importe quoi")).toBe("all");
    expect(parseCampaignFilter("draft")).toBe("draft");
  });
});

describe("summarizeProgress", () => {
  it("ne dépasse pas 99 % tant que des messages attendent", () => {
    const summary = summarizeProgress({ ...zero, sent: 199, queued: 1 });
    expect(summary).toMatchObject({ total: 200, sent: 199, pending: 1, percent: 99 });
  });
  it("atteint 100 % quand tout est traité, exclus non comptés", () => {
    const summary = summarizeProgress({ ...zero, sent: 8, failed: 2, excluded: 5 });
    expect(summary).toMatchObject({ total: 10, percent: 100, excluded: 5 });
  });
  it("gère une campagne vide", () => {
    expect(summarizeProgress(zero).percent).toBe(0);
  });
});

describe("describeEmailError", () => {
  it("décrit count_changed avec le nouveau décompte", () => {
    const message = describeEmailError({
      success: false,
      error: "x",
      code: "VALIDATION",
      details: { reason: "count_changed", currentCount: 1234 },
    });
    expect(message).toContain("1 234");
  });
  it("liste les problèmes d'un lancement bloqué", () => {
    const message = describeEmailError({
      success: false,
      error: "x",
      details: { reason: "launch_blocked", issues: ["L'objet est vide."] },
    });
    expect(message).toContain("L'objet est vide.");
  });
  it("retombe sur le message du serveur", () => {
    expect(describeEmailError({ success: false, error: "Introuvable" })).toBe("Introuvable");
  });
});

describe("draftIssues", () => {
  const complete = {
    name: "Newsletter",
    subject: "Bonjour",
    previewText: "",
    content: { ...EMPTY_EMAIL_CONTENT, blocks: [{ id: "d", type: "divider" as const }] },
    hasTarget: true,
    senderComplete: true,
  };
  it("ne signale rien d'un brouillon complet", () => {
    expect(draftIssues(complete)).toEqual([]);
  });
  it("signale chaque manque avec son étape", () => {
    const issues = draftIssues({
      ...complete,
      subject: " ",
      content: EMPTY_EMAIL_CONTENT,
      hasTarget: false,
      senderComplete: false,
    });
    expect(issues.map((issue) => issue.step)).toEqual(["contenu", "contenu", "destinataires", "envoi"]);
  });
  it("signale les emplacements à remplacer avec le champ à corriger (objet, aperçu, blocs)", () => {
    const issues = draftIssues({
      ...complete,
      name: "[Nom interne]",
      subject: "Atelier le [date]",
      previewText: "Le [jour]",
      content: {
        ...EMPTY_EMAIL_CONTENT,
        blocks: [
          { id: "h", type: "heading", text: "[Titre]" },
          { id: "b", type: "button", label: "Je m'inscris", url: "https://lien-a-remplacer.invalid/x" },
        ],
      },
    });
    expect(issues).toEqual([
      {
        message: "L'objet contient un emplacement à remplacer : [date].",
        step: "contenu",
        fieldId: "campaign-subject",
      },
      {
        message: "Le texte d'aperçu contient un emplacement à remplacer : [jour].",
        step: "contenu",
        fieldId: "campaign-preview-text",
      },
      {
        message: "Le contenu contient un emplacement à remplacer : [Titre].",
        step: "contenu",
        fieldId: "campaign-add-block",
      },
      {
        message: "Le bouton « Je m'inscris » pointe vers un lien à remplacer.",
        step: "contenu",
        fieldId: "campaign-add-block",
      },
    ]);
  });
});

describe("parsePage", () => {
  it("borne la page", () => {
    expect(parsePage("3")).toBe(3);
    expect(parsePage("0")).toBe(1);
    expect(parsePage("abc")).toBe(1);
    expect(parsePage(undefined)).toBe(1);
  });
});

describe("describeSequenceError", () => {
  const failure = (details: Record<string, unknown> | undefined, code = "VALIDATION" as const) => ({
    success: false as const,
    error: "Données invalides",
    code,
    details,
  });
  it("raisons métier en français, jamais le mot « étape »", () => {
    expect(describeSequenceError(failure({ reason: "sequence_active" }))).toBe(
      "Séquence active : mettez-la en pause pour la modifier.",
    );
    expect(
      describeSequenceError(failure({ reason: "activation_blocked", issues: ["E-mail 1 : l'objet est vide."] })),
    ).toBe("La Séquence ne peut pas encore être activée : E-mail 1 : l'objet est vide.");
    for (const reason of [
      "reorder_locked",
      "sequence_limit",
      "step_limit",
      "already_active",
      "already_paused",
      "not_active",
    ]) {
      const message = describeSequenceError(failure({ reason }));
      expect(message).not.toBe("Données invalides");
      expect(message.toLowerCase()).not.toContain("étape");
    }
  });
  it("codes génériques", () => {
    expect(describeSequenceError({ success: false, error: "Introuvable", code: "NOT_FOUND" })).toBe(
      "Cette Séquence n'existe plus : rechargez la page.",
    );
    expect(describeSequenceError({ success: false, error: "x", code: "FORBIDDEN" })).toBe(
      "Votre rôle ne permet pas cette action.",
    );
  });
});
