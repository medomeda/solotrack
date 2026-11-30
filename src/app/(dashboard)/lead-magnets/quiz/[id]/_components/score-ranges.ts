/**
 * Fonctions pures du mode « par plage de score » (ADR 006) pour l'interface : géométrie de la barre des plages,
 * libellés de score, score d'exemple de l'aperçu. Aucun calcul de résultat ici (voir `quiz-engine.ts`).
 */
import { quizScoreBounds, type RangeCoverage, rangeCoverage } from "@/lib/quiz-engine";
import type { QuizContent, QuizProfile } from "@/server/schemas/quiz-content";

/**
 * Teintes de la barre, une par profil (dans l'ordre de définition) : jetons `--tag-<teinte>-*` du thème, donc lisibles
 * en clair et en sombre. `segment` : fond doux, texte de teinte (≥ 7:1) et filet de la teinte pleine ; `dot` : pastille
 * de la légende (non textuelle, ≥ 3:1). Classes complètes pour que Tailwind les détecte.
 */
export const RANGE_TONES = [
  { dot: "bg-tag-brique-dot", segment: "bg-tag-brique-bg text-tag-brique-fg ring-tag-brique-dot" },
  { dot: "bg-tag-bleu-dot", segment: "bg-tag-bleu-bg text-tag-bleu-fg ring-tag-bleu-dot" },
  { dot: "bg-tag-olive-dot", segment: "bg-tag-olive-bg text-tag-olive-fg ring-tag-olive-dot" },
  { dot: "bg-tag-prune-dot", segment: "bg-tag-prune-bg text-tag-prune-fg ring-tag-prune-dot" },
  { dot: "bg-tag-ocre-dot", segment: "bg-tag-ocre-bg text-tag-ocre-fg ring-tag-ocre-dot" },
  { dot: "bg-tag-ardoise-dot", segment: "bg-tag-ardoise-bg text-tag-ardoise-fg ring-tag-ardoise-dot" },
  { dot: "bg-tag-menthe-dot", segment: "bg-tag-menthe-bg text-tag-menthe-fg ring-tag-menthe-dot" },
  { dot: "bg-tag-orange-dot", segment: "bg-tag-orange-bg text-tag-orange-fg ring-tag-orange-dot" },
] as const;

export type RangeTone = (typeof RANGE_TONES)[number];

export function rangeTone(index: number): RangeTone {
  return RANGE_TONES[((index % RANGE_TONES.length) + RANGE_TONES.length) % RANGE_TONES.length] as RangeTone;
}

/** Nom affiché d'un profil (« Profil 2 » tant qu'il n'est pas nommé). */
export function profileLabel(profile: Pick<QuizProfile, "name">, index: number): string {
  return profile.name.trim() || `Profil ${index + 1}`;
}

/** « 7 à 13 », ou « 7 » pour un score unique. */
export function formatScoreSpan(from: number, to: number): string {
  return from === to ? String(from) : `${from} à ${to}`;
}

/** « Score possible : de 0 à 20 points » ; « Aucun point possible » tant que rien ne rapporte de point. */
export function scorePossibleLabel(bounds: { min: number; max: number }): string {
  if (bounds.max === 0) return "Score possible : aucun point pour l'instant";
  return `Score possible : de ${bounds.min} à ${bounds.max} ${bounds.max > 1 ? "points" : "point"}`;
}

/** Une zone de la barre, en pourcentages de sa largeur (chaque score entier occupe une cellule égale). */
export type RangeBarZone = { from: number; to: number; left: number; width: number };
export type RangeBarSegment = RangeBarZone & { profileId: string; name: string; toneIndex: number };

export type RangeBar = {
  min: number;
  max: number;
  segments: RangeBarSegment[];
  gaps: RangeBarZone[];
  overlaps: RangeBarZone[];
  coverage: RangeCoverage;
};

function zone(from: number, to: number, min: number, count: number): RangeBarZone {
  return { from, to, left: ((from - min) / count) * 100, width: ((to - from + 1) / count) * 100 };
}

/**
 * Géométrie de la barre : un segment par profil dont la plage est valide et rencontre les scores possibles (bornée à
 * ceux-ci), puis les trous et les chevauchements issus de `rangeCoverage` (source unique avec la publication).
 */
export function rangeBar(content: QuizContent): RangeBar {
  const coverage = rangeCoverage(content);
  const { min, max } = coverage;
  const count = max - min + 1;
  const segments = content.profiles.flatMap((profile, index): RangeBarSegment[] => {
    const range = profile.scoreRange;
    if (!range || range.min > range.max) return [];
    const from = Math.max(range.min, min);
    const to = Math.min(range.max, max);
    if (from > to) return [];
    return [
      { ...zone(from, to, min, count), profileId: profile.id, name: profileLabel(profile, index), toneIndex: index },
    ];
  });
  return {
    min,
    max,
    segments,
    gaps: coverage.gaps.map(([from, to]) => zone(from, to, min, count)),
    overlaps: coverage.overlaps.map(([from, to]) => zone(from, to, min, count)),
    coverage,
  };
}

/** Description textuelle de la barre (lecteurs d'écran), équivalent de son dessin. */
export function rangeBarLabel(bar: RangeBar): string {
  const parts = bar.segments.map((segment) => `${segment.name} : ${formatScoreSpan(segment.from, segment.to)}`);
  const gaps = bar.gaps.map((gap) => `trou de ${formatScoreSpan(gap.from, gap.to)}`);
  const head = `Scores possibles de ${bar.min} à ${bar.max}`;
  return [head, ...parts, ...gaps].join(". ");
}

/**
 * Score d'exemple montré dans l'aperçu pour un profil : le milieu de sa plage, ramené aux scores possibles ; le score
 * minimal tant que la plage manque ou ne rencontre aucun score possible.
 */
export function exampleScoreFor(content: QuizContent, profile: Pick<QuizProfile, "scoreRange">): number {
  const { min, max } = quizScoreBounds(content);
  const range = profile.scoreRange;
  if (!range || range.min > range.max) return min;
  const from = Math.max(range.min, min);
  const to = Math.min(range.max, max);
  if (from > to) return min;
  return Math.round((from + to) / 2);
}
