import { BRAND_COLORS, type BrandColor } from "@/db/constants";

/**
 * Teintes du profil de marque (clé stockée en base, ADR 004 §5) traduites en classes des jetons `--tag-<clé>-*` du thème.
 * Source unique pour la page publique, l'aperçu du constructeur et l'écran Profil de marque.
 * Classes complètes, jamais construites par concaténation, pour que Tailwind les détecte. Aucune couleur arbitraire.
 * Contrastes du design system : texte `fg` sur fond `bg` ≥ 7:1 (clair et sombre) ; `dot` ≥ 3:1, réservé au non-textuel.
 */
export type BrandColorClasses = {
  label: string;
  /** Point, remplissage de la barre de progression, filet d'en-tête. */
  dot: string;
  /** Bandeau teinté : fond doux et texte de marque. */
  soft: string;
  /** Fond doux seul (réponse choisie). */
  softBg: string;
  /** Bouton principal : texte = fond de pastille sur fond = texte de pastille. */
  solid: string;
  /** Texte de marque sur fond doux ou neutre. */
  text: string;
  /** Piste de la barre de progression. */
  track: string;
  /** Bordure de la réponse choisie. */
  border: string;
};

export const BRAND_COLOR_CLASSES: Record<BrandColor, BrandColorClasses> = {
  brique: {
    label: "Brique",
    dot: "bg-tag-brique-dot",
    soft: "bg-tag-brique-bg text-tag-brique-fg",
    softBg: "bg-tag-brique-bg",
    solid: "bg-tag-brique-fg text-tag-brique-bg hover:bg-tag-brique-fg/90",
    text: "text-tag-brique-fg",
    track: "bg-tag-brique-bg",
    border: "border-tag-brique-dot",
  },
  orange: {
    label: "Orange",
    dot: "bg-tag-orange-dot",
    soft: "bg-tag-orange-bg text-tag-orange-fg",
    softBg: "bg-tag-orange-bg",
    solid: "bg-tag-orange-fg text-tag-orange-bg hover:bg-tag-orange-fg/90",
    text: "text-tag-orange-fg",
    track: "bg-tag-orange-bg",
    border: "border-tag-orange-dot",
  },
  ocre: {
    label: "Ocre",
    dot: "bg-tag-ocre-dot",
    soft: "bg-tag-ocre-bg text-tag-ocre-fg",
    softBg: "bg-tag-ocre-bg",
    solid: "bg-tag-ocre-fg text-tag-ocre-bg hover:bg-tag-ocre-fg/90",
    text: "text-tag-ocre-fg",
    track: "bg-tag-ocre-bg",
    border: "border-tag-ocre-dot",
  },
  olive: {
    label: "Olive",
    dot: "bg-tag-olive-dot",
    soft: "bg-tag-olive-bg text-tag-olive-fg",
    softBg: "bg-tag-olive-bg",
    solid: "bg-tag-olive-fg text-tag-olive-bg hover:bg-tag-olive-fg/90",
    text: "text-tag-olive-fg",
    track: "bg-tag-olive-bg",
    border: "border-tag-olive-dot",
  },
  menthe: {
    label: "Menthe",
    dot: "bg-tag-menthe-dot",
    soft: "bg-tag-menthe-bg text-tag-menthe-fg",
    softBg: "bg-tag-menthe-bg",
    solid: "bg-tag-menthe-fg text-tag-menthe-bg hover:bg-tag-menthe-fg/90",
    text: "text-tag-menthe-fg",
    track: "bg-tag-menthe-bg",
    border: "border-tag-menthe-dot",
  },
  ardoise: {
    label: "Ardoise",
    dot: "bg-tag-ardoise-dot",
    soft: "bg-tag-ardoise-bg text-tag-ardoise-fg",
    softBg: "bg-tag-ardoise-bg",
    solid: "bg-tag-ardoise-fg text-tag-ardoise-bg hover:bg-tag-ardoise-fg/90",
    text: "text-tag-ardoise-fg",
    track: "bg-tag-ardoise-bg",
    border: "border-tag-ardoise-dot",
  },
  bleu: {
    label: "Bleu",
    dot: "bg-tag-bleu-dot",
    soft: "bg-tag-bleu-bg text-tag-bleu-fg",
    softBg: "bg-tag-bleu-bg",
    solid: "bg-tag-bleu-fg text-tag-bleu-bg hover:bg-tag-bleu-fg/90",
    text: "text-tag-bleu-fg",
    track: "bg-tag-bleu-bg",
    border: "border-tag-bleu-dot",
  },
  prune: {
    label: "Prune",
    dot: "bg-tag-prune-dot",
    soft: "bg-tag-prune-bg text-tag-prune-fg",
    softBg: "bg-tag-prune-bg",
    solid: "bg-tag-prune-fg text-tag-prune-bg hover:bg-tag-prune-fg/90",
    text: "text-tag-prune-fg",
    track: "bg-tag-prune-bg",
    border: "border-tag-prune-dot",
  },
};

export function isBrandColor(value: string): value is BrandColor {
  return (BRAND_COLORS as readonly string[]).includes(value);
}
