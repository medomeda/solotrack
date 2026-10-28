import type { Result } from "@/lib/result";

/** Message en français pour l'échec d'une action sur les Étiquettes (jamais de détail interne). */
export function tagErrorMessage(result: Extract<Result<unknown>, { success: false }>): string {
  switch (result.code) {
    case "NAME_TAKEN":
      return "Une étiquette porte déjà ce nom";
    case "VALIDATION":
      return result.error && result.error !== "Données invalides"
        ? result.error
        : "Le nom de l'étiquette est invalide (1 à 50 caractères).";
    case "FORBIDDEN":
      return "Seul un administrateur peut gérer les étiquettes.";
    case "UNAUTHORIZED":
      return "Votre session a expiré. Reconnectez-vous puis réessayez.";
    case "NOT_FOUND":
      return "Cette étiquette n'existe plus. La liste va être rechargée.";
    default:
      return "L'opération a échoué. Réessayez dans un instant.";
  }
}
