/**
 * Format de retour unifié des Server Actions et des routes API (`.claude/rules/api-conventions.md`) :
 * jamais de `throw` brut vers le client, jamais de message interne.
 */
export type ResultErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN"
  | "VALIDATION"
  | "NOT_FOUND"
  | "DUPLICATE"
  | "NO_STAGE"
  | "INTERNAL";

/** Informations complémentaires sûres à exposer au client (jamais de donnée d'un autre workspace). */
export type ResultErrorDetails = {
  /** Identifiant du contact déjà existant dans le MÊME workspace, pour proposer « Voir la fiche ». */
  existingContactId?: string;
};

export type Result<T> =
  | { success: true; data: T }
  | { success: false; error: string; code?: ResultErrorCode; details?: ResultErrorDetails };

/** Messages génériques par code : même texte pour « n'existe pas » et « appartient à un autre workspace ». */
export const RESULT_MESSAGES: Record<ResultErrorCode, string> = {
  UNAUTHORIZED: "Non authentifié",
  FORBIDDEN: "Action non autorisée pour votre rôle",
  VALIDATION: "Données invalides",
  NOT_FOUND: "Introuvable",
  DUPLICATE: "Ce contact existe déjà",
  NO_STAGE: "Créez d'abord une étape dans les paramètres",
  INTERNAL: "Erreur serveur",
};

export function ok<T>(data: T): Result<T> {
  return { success: true, data };
}

export function fail(code: ResultErrorCode, details?: ResultErrorDetails): Result<never> {
  return details
    ? { success: false, error: RESULT_MESSAGES[code], code, details }
    : { success: false, error: RESULT_MESSAGES[code], code };
}
