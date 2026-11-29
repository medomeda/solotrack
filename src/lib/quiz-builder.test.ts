import { describe, expect, it } from "vitest";

import { validateForPublish } from "@/lib/quiz-engine";
import { defaultQuizContent, quizContentSchema } from "@/server/schemas/quiz-content";

import {
  adjacentSteps,
  answerPointsFor,
  buildShareLinks,
  countIssuesByStep,
  formatSavedAt,
  moveItem,
  newAnswer,
  newProfile,
  newQuestion,
  normalizeSlugInput,
  parseBuilderStep,
  profileAnswerCounts,
  removeProfile,
  sanitizeContentForSave,
  setAnswerPoints,
  slugFollowsTitle,
  withUtm,
} from "./quiz-builder";

const Q1 = "11111111-1111-4111-8111-111111111111";
const A1 = "22222222-2222-4222-8222-222222222221";
const A2 = "22222222-2222-4222-8222-222222222222";
const P1 = "33333333-3333-4333-8333-333333333331";
const P2 = "33333333-3333-4333-8333-333333333332";

function sampleContent() {
  const content = defaultQuizContent();
  content.profiles = [newProfile(P1), newProfile(P2)];
  content.questions = [
    {
      ...newQuestion(Q1),
      text: "Q",
      answers: [setAnswerPoints(newAnswer(A1), P1, 1), setAnswerPoints(setAnswerPoints(newAnswer(A2), P2, 3), P1, 2)],
    },
  ];
  return content;
}

describe("parseBuilderStep / adjacentSteps", () => {
  it("lit une étape connue et retombe sur Informations sinon", () => {
    expect(parseBuilderStep("capture")).toBe("capture");
    expect(parseBuilderStep(["resultats", "x"])).toBe("resultats");
    expect(parseBuilderStep("inconnue")).toBe("informations");
    expect(parseBuilderStep(undefined)).toBe("informations");
  });

  it("donne l'étape précédente et la suivante, sans déborder", () => {
    expect(parseBuilderStep("profils")).toBe("profils");
    expect(adjacentSteps("informations")).toEqual({ previous: undefined, next: "profils" });
    expect(adjacentSteps("profils")).toEqual({ previous: "informations", next: "questions" });
    expect(adjacentSteps("capture")).toEqual({ previous: "resultats", next: "publication" });
    expect(adjacentSteps("publication")).toEqual({ previous: "capture", next: undefined });
  });
});

describe("moveItem", () => {
  it("déplace d'un cran et ignore les déplacements hors bornes", () => {
    expect(moveItem(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
    expect(moveItem(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"]);
    expect(moveItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 1, 1)).toEqual(["a", "b"]);
  });

  it("ne modifie pas la liste d'origine", () => {
    const list = ["a", "b"];
    moveItem(list, 0, 1);
    expect(list).toEqual(["a", "b"]);
  });
});

describe("points par profil : setAnswerPoints / removeProfile / profileAnswerCounts", () => {
  it("fixe les points d'un profil (entier borné 0..10), garde l'entrée à 0, ne touche pas aux autres", () => {
    const answer = setAnswerPoints(newAnswer(A1), P1, 4);
    expect(answer.profilePoints).toEqual([{ profileId: P1, points: 4 }]);
    const both = setAnswerPoints(answer, P2, 2);
    expect(both.profilePoints).toEqual([
      { profileId: P1, points: 4 },
      { profileId: P2, points: 2 },
    ]);
    expect(setAnswerPoints(both, P1, 0).profilePoints).toEqual([
      { profileId: P1, points: 0 },
      { profileId: P2, points: 2 },
    ]);
    expect(answerPointsFor(setAnswerPoints(both, P1, 42), P1)).toBe(10);
    expect(answerPointsFor(setAnswerPoints(both, P1, -3), P1)).toBe(0);
    expect(answerPointsFor(setAnswerPoints(both, P1, 2.6), P1)).toBe(3);
    expect(answerPointsFor(newAnswer(A1), P1)).toBe(0);
    // Immuable
    expect(answer.profilePoints).toEqual([{ profileId: P1, points: 4 }]);
  });

  it("retire le profil et ses entrées de points dans chaque réponse", () => {
    const next = removeProfile(sampleContent(), P1);
    expect(next.profiles.map((profile) => profile.id)).toEqual([P2]);
    expect(next.questions[0]?.answers.map((answer) => answer.profilePoints)).toEqual([
      [],
      [{ profileId: P2, points: 3 }],
    ]);
    expect(quizContentSchema.safeParse(next).success).toBe(true);
  });

  it("compte les réponses donnant au moins un point à chaque profil (0 pour un profil jamais visé)", () => {
    const content = sampleContent();
    expect(profileAnswerCounts(content)).toEqual(
      new Map([
        [P1, 2],
        [P2, 1],
      ]),
    );
    expect(profileAnswerCounts(removeProfile(content, P1))).toEqual(new Map([[P2, 1]]));
    const zero = {
      ...content,
      questions: content.questions.map((q) => ({ ...q, answers: q.answers.map((a) => setAnswerPoints(a, P2, 0)) })),
    };
    expect(profileAnswerCounts(zero).get(P2)).toBe(0);
  });

  it("nouveau profil : listes du résultat vides, valide en brouillon", () => {
    expect(newProfile(P1)).toMatchObject({ strengths: [], improvements: [], recommendations: [], tagId: null });
    expect(quizContentSchema.safeParse(sampleContent()).success).toBe(true);
  });
});

describe("sanitizeContentForSave", () => {
  it("retire les choix vides de « Comment nous avez-vous connu ? » pour respecter le contrat", () => {
    const content = sampleContent();
    content.capture.heardFrom = { enabled: true, options: ["Instagram", "", "  "], allowOther: true };
    const sanitized = sanitizeContentForSave(content);
    expect(sanitized.capture.heardFrom.options).toEqual(["Instagram"]);
    expect(quizContentSchema.safeParse(sanitized).success).toBe(true);
    // Le contenu brut, lui, serait refusé par le serveur
    expect(quizContentSchema.safeParse(content).success).toBe(false);
  });
});

describe("countIssuesByStep", () => {
  it("regroupe les problèmes bloquants par étape", () => {
    const issues = validateForPublish({ title: "", content: defaultQuizContent(), tagIds: new Set() });
    expect(countIssuesByStep(issues)).toEqual({ informations: 1, profils: 1, questions: 1 });
  });
});

describe("adresse publique", () => {
  it("reconnaît une adresse qui suit encore le titre, même suffixée", () => {
    expect(slugFollowsTitle("talent-impact", "Talent Impact")).toBe(true);
    expect(slugFollowsTitle("talent-impact-3", "Talent Impact")).toBe(true);
    expect(slugFollowsTitle("mon-quiz", "Talent Impact")).toBe(false);
  });

  it("normalise la saisie libre (accents, majuscules, espaces) sans couper ce qui est en cours", () => {
    expect(normalizeSlugInput("Été Créatif")).toBe("ete-creatif");
    expect(normalizeSlugInput("--a__b--")).toBe("a-b-");
    expect(normalizeSlugInput("ab")).toBe("ab");
  });
});

describe("partage", () => {
  const url = "https://app.exemple.fr/q/talent-impact";

  it("ajoute les UTM en remplaçant ceux qui existent", () => {
    const tracked = new URL(withUtm(`${url}?utm_source=vieux`, { source: "email", medium: "email", campaign: "x" }));
    expect(tracked.searchParams.get("utm_source")).toBe("email");
    expect(tracked.searchParams.get("utm_medium")).toBe("email");
    expect(tracked.searchParams.get("utm_campaign")).toBe("x");
  });

  it("produit un lien par canal avec UTM pré-remplis et un lien d'ouverture adapté", () => {
    const links = buildShareLinks(url, "talent-impact", "Talent Impact");
    expect(links.map((link) => link.channel)).toEqual(["facebook", "email", "whatsapp", "direct"]);
    for (const link of links) {
      const tracked = new URL(link.trackedUrl);
      expect(tracked.origin + tracked.pathname).toBe(url);
      expect(tracked.searchParams.get("utm_campaign")).toBe("talent-impact");
    }
    const [facebook, email, whatsapp, direct] = links;
    expect(new URL(facebook?.trackedUrl ?? "").searchParams.get("utm_source")).toBe("facebook");
    expect(facebook?.shareUrl).toMatch(/^https:\/\/www\.facebook\.com\/sharer\/sharer\.php\?u=/);
    expect(decodeURIComponent(facebook?.shareUrl ?? "")).toContain("utm_source=facebook");
    expect(email?.shareUrl).toMatch(/^mailto:\?subject=/);
    expect(decodeURIComponent(email?.shareUrl ?? "")).toContain("« Talent Impact »");
    expect(whatsapp?.shareUrl).toMatch(/^https:\/\/wa\.me\/\?text=/);
    expect(direct?.shareUrl).toBeNull();
    expect(new URL(direct?.trackedUrl ?? "").searchParams.get("utm_source")).toBe("lien-direct");
  });
});

describe("formatSavedAt", () => {
  it("affiche l'heure de Paris", () => {
    expect(formatSavedAt(new Date("2026-11-28T13:05:00Z"))).toBe("Enregistré à 14:05");
  });
});
