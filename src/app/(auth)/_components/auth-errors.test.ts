import { describe, expect, it } from "vitest";

import {
  getLoginErrorMessage,
  getSignupErrorMessage,
  LOGIN_ERROR_MESSAGE,
  RATE_LIMIT_ERROR_MESSAGE,
  SIGNUP_CLOSED_MESSAGE,
  SIGNUP_ERROR_MESSAGE,
  UNEXPECTED_ERROR_MESSAGE,
} from "./auth-errors";

describe("getLoginErrorMessage", () => {
  it("renvoie le même message pour un compte inconnu et un mauvais mot de passe (401)", () => {
    expect(getLoginErrorMessage({ status: 401, code: "INVALID_EMAIL_OR_PASSWORD" })).toBe(LOGIN_ERROR_MESSAGE);
    expect(getLoginErrorMessage({ status: 401 })).toBe(LOGIN_ERROR_MESSAGE);
  });

  it("signale la limitation de débit (429) et les erreurs serveur", () => {
    expect(getLoginErrorMessage({ status: 429 })).toBe(RATE_LIMIT_ERROR_MESSAGE);
    expect(getLoginErrorMessage({ status: 500 })).toBe(UNEXPECTED_ERROR_MESSAGE);
  });

  it("n'expose jamais le texte brut du serveur", () => {
    const failure = { status: 401, message: "User not found" } as { status: number };
    expect(getLoginErrorMessage(failure)).toBe(LOGIN_ERROR_MESSAGE);
  });
});

describe("getSignupErrorMessage", () => {
  it("reconnaît l'inscription fermée par son code BetterAuth (HTTP 400 observé à l'exécution)", () => {
    expect(getSignupErrorMessage({ status: 400, code: "EMAIL_PASSWORD_SIGN_UP_DISABLED" })).toBe(SIGNUP_CLOSED_MESSAGE);
  });

  it("garde un message unique pour toute autre erreur, y compris une adresse déjà utilisée (pas d'énumération)", () => {
    expect(getSignupErrorMessage({ status: 422, code: "USER_ALREADY_EXISTS" })).toBe(SIGNUP_ERROR_MESSAGE);
    expect(getSignupErrorMessage({ status: 400, code: "PASSWORD_TOO_SHORT" })).toBe(SIGNUP_ERROR_MESSAGE);
  });

  it("signale la limitation de débit (429) et les erreurs serveur", () => {
    expect(getSignupErrorMessage({ status: 429 })).toBe(RATE_LIMIT_ERROR_MESSAGE);
    expect(getSignupErrorMessage({ status: 503 })).toBe(UNEXPECTED_ERROR_MESSAGE);
  });
});
