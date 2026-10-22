/** Messages d'erreur d'authentification affichés à l'utilisateur : toujours génériques, jamais le texte du serveur. */
export const LOGIN_ERROR_MESSAGE = "E-mail ou mot de passe incorrect.";
export const RATE_LIMIT_ERROR_MESSAGE = "Trop de tentatives, réessayez dans une minute.";
export const SIGNUP_CLOSED_MESSAGE = "Les inscriptions sont fermées.";
export const SIGNUP_ERROR_MESSAGE = "Impossible de créer le compte. Vérifiez les informations saisies.";
export const UNEXPECTED_ERROR_MESSAGE = "Une erreur est survenue. Réessayez dans un instant.";

type AuthFailure = { readonly status?: number; readonly code?: string } | null | undefined;

// Code renvoyé par BetterAuth (HTTP 400, vérifié à l'exécution) quand AUTH_SIGNUP_ENABLED n'est pas « true ».
const SIGNUP_DISABLED_CODE = "EMAIL_PASSWORD_SIGN_UP_DISABLED";

export function getLoginErrorMessage(error: AuthFailure): string {
  if (error?.status === 429) return RATE_LIMIT_ERROR_MESSAGE;
  if (error?.status !== undefined && error.status >= 500) return UNEXPECTED_ERROR_MESSAGE;
  return LOGIN_ERROR_MESSAGE;
}

export function getSignupErrorMessage(error: AuthFailure): string {
  if (error?.status === 429) return RATE_LIMIT_ERROR_MESSAGE;
  if (error?.code === SIGNUP_DISABLED_CODE || error?.status === 403) return SIGNUP_CLOSED_MESSAGE;
  if (error?.status !== undefined && error.status >= 500) return UNEXPECTED_ERROR_MESSAGE;
  // Message unique, y compris pour une adresse déjà utilisée : pas d'énumération de comptes.
  return SIGNUP_ERROR_MESSAGE;
}
