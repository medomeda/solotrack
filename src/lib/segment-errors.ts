import type { Result } from "@/lib/result";

/** Message en français pour l'échec d'une action sur les Segments (jamais de détail interne). */
export function segmentErrorMessage(result: Extract<Result<unknown>, { success: false }>): string {
  switch (result.code) {
    case "NAME_TAKEN":
      return "Un Segment porte déjà ce nom";
    case "VALIDATION":
      return "Le nom du Segment est invalide (1 à 60 caractères) ou aucun filtre n'est actif.";
    case "FORBIDDEN":
      return "Seul un administrateur peut gérer les Segments.";
    case "UNAUTHORIZED":
      return "Votre session a expiré. Reconnectez-vous puis réessayez.";
    case "NOT_FOUND":
      return "Ce Segment n'existe plus. La liste va être rechargée.";
    default:
      return "L'opération a échoué. Réessayez dans un instant.";
  }
}
