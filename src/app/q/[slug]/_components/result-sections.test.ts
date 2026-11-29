import { describe, expect, it } from "vitest";

import { resultSectionsOf } from "./result-sections";

describe("resultSectionsOf", () => {
  it("rien tant que la suite est verrouillée (capture obligatoire non faite)", () => {
    expect(resultSectionsOf(null)).toEqual([]);
  });

  it("forces, axes de progrès, recommandations dans cet ordre ; listes vides et éléments blancs écartés", () => {
    const sections = resultSectionsOf({
      strengths: ["Rigueur", "  "],
      improvements: [],
      recommendations: [" Planifiez "],
      ctaLabel: null,
      ctaUrl: null,
    });
    expect(sections).toEqual([
      { key: "strengths", title: "Vos forces", items: ["Rigueur"] },
      { key: "recommendations", title: "Nos recommandations", items: ["Planifiez"] },
    ]);
  });
});
