import { Fraunces } from "next/font/google";

/**
 * Police des titres (design system §4) : réservée aux h1, h2 et aux chiffres clés.
 * Volontairement hors de `registry.ts` : elle ne doit pas devenir une option du sélecteur de police.
 */
export const headingFont = Fraunces({
  subsets: ["latin"],
  axes: ["opsz"],
  variable: "--font-fraunces",
});
