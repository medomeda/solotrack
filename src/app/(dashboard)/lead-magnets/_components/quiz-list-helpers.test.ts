import { describe, expect, it } from "vitest";

import { describeDeletionImpact, parseQuizFilter, quizDisplayTitle, quizFilterHref } from "./quiz-list-helpers";

describe("filtre de la liste", () => {
  it("lit un statut connu, retombe sur « En cours » sinon", () => {
    expect(parseQuizFilter("archived")).toBe("archived");
    expect(parseQuizFilter(["published"])).toBe("published");
    expect(parseQuizFilter("supprime")).toBe("active");
    expect(parseQuizFilter(undefined)).toBe("active");
  });

  it("garde l'adresse courte pour le filtre par défaut", () => {
    expect(quizFilterHref("active")).toBe("/lead-magnets");
    expect(quizFilterHref("draft")).toBe("/lead-magnets?statut=draft");
  });
});

describe("describeDeletionImpact", () => {
  it("annonce les pertes chiffrées et ce qui est conservé", () => {
    const text = describeDeletionImpact({ completed: 12, captured: 8, started: 30, visits: 1500 });
    expect(text).toContain("12 quiz terminés (dont 8 avec un contact capturé)");
    expect(text).toContain("30 démarrages");
    expect(text).toMatch(/1\s500 visites/);
    expect(text).toContain("Les contacts, leurs Étiquettes et leurs Activités sont conservés.");
  });

  it("accorde au singulier", () => {
    const text = describeDeletionImpact({ completed: 1, captured: 0, started: 0, visits: 1 });
    expect(text).toContain("1 quiz terminé (dont 0 avec un contact capturé),");
    expect(text).toContain("0 démarrage,");
    expect(text).toContain("1 visite ");
  });
});

describe("quizDisplayTitle", () => {
  it("remplace un titre vide", () => {
    expect(quizDisplayTitle("  ")).toBe("Quiz sans titre");
    expect(quizDisplayTitle("Talent Impact")).toBe("Talent Impact");
  });
});
