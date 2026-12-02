import type { BrandColor } from "@/db/constants";

/**
 * Teintes du Profil de marque en hexadécimal, POUR LES E-MAILS SEULEMENT : une messagerie ne connaît pas les variables CSS
 * du thème, les couleurs doivent être écrites en ligne. Exception documentée à la règle « jetons du thème » (qui vise les
 * composants de l'application). `accent` = fond de bouton et titre (contraste >= 4,5:1 avec du blanc).
 */
export const EMAIL_BRAND_PALETTE: Record<BrandColor, { accent: string; soft: string }> = {
  brique: { accent: "#9b3b2c", soft: "#f8e9e6" },
  orange: { accent: "#a14a0c", soft: "#fbece0" },
  ocre: { accent: "#8a6410", soft: "#f6efdb" },
  olive: { accent: "#5b6b1c", soft: "#eef1de" },
  menthe: { accent: "#1d6b52", soft: "#e2f3ec" },
  ardoise: { accent: "#3f5568", soft: "#e8edf1" },
  bleu: { accent: "#1f5aa6", soft: "#e4eef9" },
  prune: { accent: "#7a3a77", soft: "#f3e6f2" },
};

export function brandHex(color: string): { accent: string; soft: string } {
  return EMAIL_BRAND_PALETTE[color as BrandColor] ?? EMAIL_BRAND_PALETTE.bleu;
}
