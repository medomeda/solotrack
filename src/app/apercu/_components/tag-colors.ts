import type { TagColor } from "@/mocks/types";

/**
 * Classes complètes (et non construites par concaténation) pour que Tailwind les détecte.
 * Les teintes viennent des jetons `--tag-*` du thème (design system §3).
 */
export const TAG_CLASSES: Record<TagColor, { pill: string; dot: string; fill: string }> = {
  brique: { pill: "bg-tag-brique-bg text-tag-brique-fg", dot: "bg-tag-brique-dot", fill: "fill-tag-brique-dot" },
  orange: { pill: "bg-tag-orange-bg text-tag-orange-fg", dot: "bg-tag-orange-dot", fill: "fill-tag-orange-dot" },
  ocre: { pill: "bg-tag-ocre-bg text-tag-ocre-fg", dot: "bg-tag-ocre-dot", fill: "fill-tag-ocre-dot" },
  olive: { pill: "bg-tag-olive-bg text-tag-olive-fg", dot: "bg-tag-olive-dot", fill: "fill-tag-olive-dot" },
  menthe: { pill: "bg-tag-menthe-bg text-tag-menthe-fg", dot: "bg-tag-menthe-dot", fill: "fill-tag-menthe-dot" },
  ardoise: { pill: "bg-tag-ardoise-bg text-tag-ardoise-fg", dot: "bg-tag-ardoise-dot", fill: "fill-tag-ardoise-dot" },
  bleu: { pill: "bg-tag-bleu-bg text-tag-bleu-fg", dot: "bg-tag-bleu-dot", fill: "fill-tag-bleu-dot" },
  prune: { pill: "bg-tag-prune-bg text-tag-prune-fg", dot: "bg-tag-prune-dot", fill: "fill-tag-prune-dot" },
};
