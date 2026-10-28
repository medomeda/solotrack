/**
 * Les huit teintes proposées pour une Étape ou une Étiquette (design system §3).
 * Valeurs hexadécimales (la base stocke un hexadécimal, validé par un CHECK) calculées pour oklch(0.60 0.14 H) :
 * même teinte que les jetons `--tag-*-dot` du thème en mode clair.
 * Contraste de la pastille teintée (voir `color-pill.tsx`) mesuré à au moins 5,6:1 en clair comme en sombre.
 */
export const TAG_PALETTE = [
  { name: "Brique", hex: "#c65954" },
  { name: "Orange", hex: "#be6517" },
  { name: "Ocre", hex: "#a17a00" },
  { name: "Olive", hex: "#649029" },
  { name: "Menthe", hex: "#009a73" },
  { name: "Ardoise", hex: "#0093b4" },
  { name: "Bleu", hex: "#4081d2" },
  { name: "Prune", hex: "#b55b9a" },
] as const;

export type TagPaletteName = (typeof TAG_PALETTE)[number]["name"];

const BY_NAME = new Map<string, string>(TAG_PALETTE.map((entry) => [entry.name, entry.hex]));

export function paletteHex(name: TagPaletteName): string {
  const hex = BY_NAME.get(name);
  if (!hex) throw new Error(`Teinte inconnue : ${name}`);
  return hex;
}
