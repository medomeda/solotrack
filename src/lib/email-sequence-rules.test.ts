import { describe, expect, it } from "vitest";

import { type ActivationInput, activationIssues, describeDelay, isSequenceEditable } from "@/lib/email-sequence-rules";
import { SAMPLE_CONTENT } from "@/test/email-fixtures";

const step = (overrides: Partial<ActivationInput["steps"][number]> = {}) => ({
  id: "s1",
  subject: "Bienvenue {{prenom}}",
  previewText: null,
  content: SAMPLE_CONTENT,
  ...overrides,
});

const ready: ActivationInput = {
  sequence: { name: "Bienvenue", triggerType: "tag_added" },
  steps: [step()],
  senderComplete: true,
  triggerExists: true,
  quizConsentReviewed: true,
};

describe("activationIssues", () => {
  it("Séquence prête : aucun problème", () => {
    expect(activationIssues(ready)).toEqual({ blocking: [], warnings: [] });
  });

  it("chaque contrôle bloquant", () => {
    const fields = (input: Partial<ActivationInput>) =>
      activationIssues({ ...ready, ...input }).blocking.map((i) => i.field);
    expect(fields({ sequence: { name: " ", triggerType: "tag_added" } })).toEqual(["name"]);
    expect(fields({ sequence: { name: "x", triggerType: null } })).toEqual(["trigger"]);
    expect(fields({ triggerExists: false })).toEqual(["trigger"]);
    expect(fields({ steps: [] })).toEqual(["steps"]);
    expect(fields({ senderComplete: false })).toEqual(["sender"]);
    expect(fields({ domainConfigured: false })).toEqual(["domain"]);
    expect(fields({ steps: [step({ subject: "" })] })).toEqual(["subject"]);
    expect(fields({ steps: [step({ subject: "Bonjour {{nom}}" })] })).toEqual(["subject"]);
    expect(fields({ steps: [step({ content: { bad: true } })] })).toEqual(["content"]);
    expect(fields({ steps: [step({ content: { ...SAMPLE_CONTENT, blocks: [] } })] })).toEqual(["content"]);
  });

  it("emplacements et liens à remplacer, pour CHAQUE e-mail, préfixés par son rang", () => {
    const result = activationIssues({
      ...ready,
      steps: [
        step(),
        step({
          id: "s2",
          subject: "Votre [offre]",
          content: {
            ...SAMPLE_CONTENT,
            blocks: [{ id: "b", type: "button", label: "Réserver", url: "https://lien-a-remplacer.invalid/rdv" }],
          },
        }),
      ],
    });
    expect(result.blocking.map((i) => [i.field, i.stepId])).toEqual([
      ["subject", "s2"],
      ["links", "s2"],
    ]);
    expect(result.blocking[0]?.message).toMatch(/^E-mail 2 : l'objet contient un emplacement à remplacer : \[offre\]/);
  });

  it("avertissements non bloquants", () => {
    const result = activationIssues({
      ...ready,
      sequence: { name: "Q", triggerType: "quiz_completed" },
      quizConsentReviewed: false,
      triggerQuizPublished: false,
      sameTriggerActiveCount: 1,
    });
    expect(result.blocking).toEqual([]);
    expect(result.warnings.map((i) => i.field)).toEqual(["quiz_consent", "quiz_unpublished", "same_trigger"]);
  });

  it("aucun message ne contient le mot « étape »", () => {
    const all = activationIssues({
      ...ready,
      sequence: { name: "", triggerType: null },
      steps: [],
      senderComplete: false,
      quizConsentReviewed: false,
      sameTriggerActiveCount: 2,
    });
    for (const issue of [...all.blocking, ...all.warnings]) expect(issue.message.toLowerCase()).not.toContain("étape");
  });
});

describe("aides", () => {
  it("isSequenceEditable : brouillon et pause seulement", () => {
    expect(isSequenceEditable("draft")).toBe(true);
    expect(isSequenceEditable("paused")).toBe(true);
    expect(isSequenceEditable("active")).toBe(false);
  });
  it("describeDelay", () => {
    expect(describeDelay(0, 9)).toBe("Immédiatement");
    expect(describeDelay(1, 9)).toBe("Attendre 1 jour, envoi à 9 h");
    expect(describeDelay(2, 18)).toBe("Attendre 2 jours, envoi à 18 h");
  });
});
