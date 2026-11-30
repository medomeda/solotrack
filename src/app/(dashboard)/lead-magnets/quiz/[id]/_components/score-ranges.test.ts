import { describe, expect, it } from "vitest";

import { setProfileRange } from "@/lib/quiz-builder";
import type { QuizContent } from "@/server/schemas/quiz-content";
import { publishableContent, rangesContent } from "@/test/quiz-fixtures";

import {
  exampleScoreFor,
  formatScoreSpan,
  profileLabel,
  RANGE_TONES,
  rangeBar,
  rangeBarLabel,
  rangeTone,
  scorePossibleLabel,
} from "./score-ranges";

/** Scores possibles 3 à 10 ; A = 3..6, B = 7..10 (couverture complète). */
function content(): QuizContent {
  return rangesContent(publishableContent([]).content);
}

describe("formatScoreSpan et scorePossibleLabel", () => {
  it("écrit « de à » ou le score unique", () => {
    expect(formatScoreSpan(7, 13)).toBe("7 à 13");
    expect(formatScoreSpan(5, 5)).toBe("5");
  });

  it("annonce l'étendue du score, ou l'absence de points", () => {
    expect(scorePossibleLabel({ min: 3, max: 10 })).toBe("Score possible : de 3 à 10 points");
    expect(scorePossibleLabel({ min: 0, max: 1 })).toBe("Score possible : de 0 à 1 point");
    expect(scorePossibleLabel({ min: 0, max: 0 })).toBe("Score possible : aucun point pour l'instant");
  });
});

describe("rangeTone et profileLabel", () => {
  it("boucle sur les huit teintes du thème, sans couleur arbitraire", () => {
    expect(rangeTone(0)).toBe(RANGE_TONES[0]);
    expect(rangeTone(8)).toBe(RANGE_TONES[0]);
    expect(rangeTone(-1)).toBe(RANGE_TONES[7]);
    for (const tone of RANGE_TONES) {
      expect(`${tone.dot} ${tone.segment}`).not.toMatch(/#|oklch|rgb|\[/);
    }
  });

  it("nomme un profil sans nom par sa position", () => {
    expect(profileLabel({ name: "  Avancée " }, 0)).toBe("Avancée");
    expect(profileLabel({ name: "" }, 1)).toBe("Profil 2");
  });
});

describe("rangeBar", () => {
  it("place un segment par profil en pourcentages des scores possibles, sans trou ni chevauchement", () => {
    const bar = rangeBar(content());
    expect([bar.min, bar.max]).toEqual([3, 10]);
    expect(bar.segments.map((s) => [s.name, s.from, s.to])).toEqual([
      ["Bâtisseuse", 3, 6],
      ["Visionnaire", 7, 10],
    ]);
    expect(bar.segments[0]).toMatchObject({ left: 0, width: 50 });
    expect(bar.segments[1]).toMatchObject({ left: 50, width: 50 });
    expect(bar.gaps).toEqual([]);
    expect(bar.overlaps).toEqual([]);
  });

  it("dessine le trou entre deux plages", () => {
    const base = content();
    const withGap = setProfileRange(base, base.profiles[1]?.id ?? "", { min: 9, max: 10 });
    const bar = rangeBar(withGap);
    expect(bar.gaps).toEqual([{ from: 7, to: 8, left: 50, width: 25 }]);
    expect(bar.coverage.gaps).toEqual([[7, 8]]);
  });

  it("dessine le chevauchement et borne une plage qui dépasse les scores possibles", () => {
    const base = content();
    const [a, b] = base.profiles;
    const overlapping = setProfileRange(setProfileRange(base, a?.id ?? "", { min: 0, max: 8 }), b?.id ?? "", {
      min: 7,
      max: 300,
    });
    const bar = rangeBar(overlapping);
    expect(bar.segments.map((s) => [s.from, s.to])).toEqual([
      [3, 8],
      [7, 10],
    ]);
    expect(bar.overlaps).toEqual([{ from: 7, to: 8, left: 50, width: 25 }]);
  });

  it("ignore une plage manquante, invalide ou hors des scores possibles", () => {
    const base = content();
    const [a, b] = base.profiles;
    const noRange = setProfileRange(base, a?.id ?? "", null);
    expect(rangeBar(noRange).segments.map((s) => s.name)).toEqual(["Visionnaire"]);
    const invalid = setProfileRange(base, a?.id ?? "", { min: 6, max: 3 });
    expect(rangeBar(invalid).segments.map((s) => s.name)).toEqual(["Visionnaire"]);
    const outside = setProfileRange(base, b?.id ?? "", { min: 100, max: 120 });
    expect(rangeBar(outside).segments.map((s) => s.name)).toEqual(["Bâtisseuse"]);
  });

  it("décrit la barre pour les lecteurs d'écran", () => {
    const base = content();
    const label = rangeBarLabel(rangeBar(base));
    expect(label).toBe("Scores possibles de 3 à 10. Bâtisseuse : 3 à 6. Visionnaire : 7 à 10");
    const withGap = setProfileRange(base, base.profiles[1]?.id ?? "", { min: 9, max: 10 });
    expect(rangeBarLabel(rangeBar(withGap))).toContain("trou de 7 à 8");
  });
});

describe("exampleScoreFor", () => {
  it("prend le milieu de la plage, ramenée aux scores possibles", () => {
    const base = content();
    const [a, b] = base.profiles;
    expect(exampleScoreFor(base, a ?? { scoreRange: null })).toBe(5);
    expect(exampleScoreFor(base, b ?? { scoreRange: null })).toBe(9);
    expect(exampleScoreFor(base, { scoreRange: { min: 0, max: 300 } })).toBe(7);
  });

  it("retombe sur le score minimal sans plage utilisable", () => {
    const base = content();
    expect(exampleScoreFor(base, { scoreRange: null })).toBe(3);
    expect(exampleScoreFor(base, { scoreRange: { min: 9, max: 2 } })).toBe(3);
    expect(exampleScoreFor(base, { scoreRange: { min: 50, max: 60 } })).toBe(3);
  });
});
