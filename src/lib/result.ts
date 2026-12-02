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
  | "NAME_TAKEN"
  | "NO_STAGE"
  | "STAGE_NOT_EMPTY"
  | "LAST_STAGE"
  | "INTERNAL";

/** Informations complémentaires sûres à exposer au client (jamais de donnée d'un autre workspace). */
export type ResultErrorDetails = {
  /** Identifiant du contact déjà existant dans le MÊME workspace, pour proposer « Voir la fiche ». */
  existingContactId?: string;
  /** Nombre actuel de contacts correspondant au filtre (actions groupées : l'ensemble a changé). */
  currentCount?: number;
  /** Cause métier lisible par machine (ex. `sender_incomplete`, `not_draft`, `no_recipients`, `limit_above_platform`). */
  reason?: string;
  /** Problèmes bloquants listés en français (contrôles avant lancement). */
  issues?: string[];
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
  NAME_TAKEN: "Ce nom est déjà utilisé",
  NO_STAGE: "Créez d'abord une étape dans les paramètres",
  STAGE_NOT_EMPTY: "Cette étape contient des contacts",
  LAST_STAGE: "Impossible de supprimer la dernière étape",
  INTERNAL: "Erreur serveur",
};

export function ok<T>(data: T): Result<T> {
  return { success: true, data };
}

/** `message` : texte plus précis que le message générique du code (jamais de détail interne). */
export function fail(code: ResultErrorCode, details?: ResultErrorDetails, message?: string): Result<never> {
  const error = message ?? RESULT_MESSAGES[code];
  return details ? { success: false, error, code, details } : { success: false, error, code };
}
