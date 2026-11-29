import { describe, expect, it } from "vitest";

import { buildFunnel, describeStatsPeriod, describeTrafficRow, formatRate, isStatsEmpty } from "./stats-helpers";

describe("formatRate", () => {
  it("arrondit et borne entre 0 et 100 %", () => {
    expect(formatRate(0.426)).toBe("43 %");
    expect(formatRate(0)).toBe("0 %");
    expect(formatRate(1.4)).toBe("100 %");
    expect(formatRate(Number.NaN)).toBe("0 %");
  });
});

describe("buildFunnel", () => {
  it("calcule la part conservée d'une étape à l'autre", () => {
    expect(buildFunnel({ visits: 200, starts: 100, completions: 40, captures: 10 })).toEqual([
      { label: "Visites", value: 200, ofPrevious: null },
      { label: "Démarrages", value: 100, ofPrevious: 0.5 },
      { label: "Quiz terminés", value: 40, ofPrevious: 0.4 },
      { label: "Contacts capturés", value: 10, ofPrevious: 0.25 },
    ]);
  });

  it("évite la division par zéro", () => {
    expect(buildFunnel({ visits: 0, starts: 0, completions: 0, captures: 0 })[1]?.ofPrevious).toBe(0);
  });
});

describe("describeTrafficRow", () => {
  it("détaille terminés et capturés, avec les accords", () => {
    expect(describeTrafficRow({ visits: 3, completions: 2, captures: 1 })).toBe("visites · 2 terminés · 1 capturé");
    expect(describeTrafficRow({ visits: 1, completions: 0, captures: 0 })).toBe("visite · 0 terminé · 0 capturé");
  });
});

describe("describeStatsPeriod / isStatsEmpty", () => {
  it("annonce la période par défaut (depuis la première publication)", () => {
    expect(describeStatsPeriod(new Date("2026-11-03T10:00:00Z"))).toBe("Depuis le 3 novembre 2026");
    expect(describeStatsPeriod(null)).toBe("Depuis la création du quiz");
  });

  it("détecte l'état vide avant le premier passage", () => {
    expect(isStatsEmpty({ visits: 0, starts: 0, completions: 0 })).toBe(true);
    expect(isStatsEmpty({ visits: 1, starts: 0, completions: 0 })).toBe(false);
  });
});
