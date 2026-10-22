/**
 * Pastille de la couleur choisie par l'utilisateur pour une Étape ou une Étiquette.
 * La couleur est une donnée (hexadécimal enregistré en base), pas un choix de style : seule exception aux jetons du thème.
 */
export function ColorDot({ color }: { color: string }) {
  return (
    <span aria-hidden className="inline-block size-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} />
  );
}
