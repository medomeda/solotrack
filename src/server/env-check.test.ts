import { describe, expect, it } from "vitest";

import { assertProductionEnv, checkProductionEnv } from "@/server/env-check";

const VALID: NodeJS.ProcessEnv = {
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://blm:mot-de-passe@db:5432/blm",
  BETTER_AUTH_SECRET: "a".repeat(64),
  BETTER_AUTH_URL: "https://app.exemple.fr",
  PUBLIC_HASH_SECRET: "b".repeat(64),
  UNSUBSCRIBE_SECRET: "c".repeat(64),
  CRON_SECRET: "d".repeat(64),
};

describe("checkProductionEnv (ADR 010 §3.1)", () => {
  it("accepte un environnement complet (transport simulé par défaut)", () => {
    expect(checkProductionEnv(VALID)).toEqual({ ok: true });
    expect(checkProductionEnv({ ...VALID, EMAIL_TRANSPORT: "simulated" })).toEqual({ ok: true });
  });

  it.each([
    "DATABASE_URL",
    "BETTER_AUTH_SECRET",
    "BETTER_AUTH_URL",
    "PUBLIC_HASH_SECRET",
    "UNSUBSCRIBE_SECRET",
    "CRON_SECRET",
  ])("signale la variable manquante %s (absente ou vide)", (name) => {
    const absent = { ...VALID };
    delete absent[name];
    expect(checkProductionEnv(absent)).toEqual({ ok: false, invalidVariables: [name] });
    expect(checkProductionEnv({ ...VALID, [name]: "" })).toEqual({ ok: false, invalidVariables: [name] });
  });

  it("signale les secrets trop courts", () => {
    const result = checkProductionEnv({
      ...VALID,
      BETTER_AUTH_SECRET: "x".repeat(31),
      PUBLIC_HASH_SECRET: "x".repeat(15),
      UNSUBSCRIBE_SECRET: "x".repeat(31),
      CRON_SECRET: "x".repeat(15),
    });
    expect(result).toEqual({
      ok: false,
      invalidVariables: ["BETTER_AUTH_SECRET", "CRON_SECRET", "PUBLIC_HASH_SECRET", "UNSUBSCRIBE_SECRET"],
    });
  });

  it.each([
    "http://app.exemple.fr",
    "https://app.exemple.fr/",
    "https://app.exemple.fr/chemin",
    "app.exemple.fr",
    "https://app.exemple.fr?x=1",
  ])("refuse l'adresse publique %s", (url) => {
    expect(checkProductionEnv({ ...VALID, BETTER_AUTH_URL: url })).toEqual({
      ok: false,
      invalidVariables: ["BETTER_AUTH_URL"],
    });
  });

  it("tolère http://localhost (test local de l'image) et une adresse https avec port", () => {
    expect(checkProductionEnv({ ...VALID, BETTER_AUTH_URL: "http://localhost:3091" })).toEqual({ ok: true });
    expect(checkProductionEnv({ ...VALID, BETTER_AUTH_URL: "https://app.exemple.fr:8443" })).toEqual({ ok: true });
  });

  it("refuse une DATABASE_URL qui n'est pas PostgreSQL", () => {
    expect(checkProductionEnv({ ...VALID, DATABASE_URL: "mysql://u:p@db/x" })).toEqual({
      ok: false,
      invalidVariables: ["DATABASE_URL"],
    });
  });

  it("transport resend incomplet : clé et adresse d'envoi exigées", () => {
    expect(checkProductionEnv({ ...VALID, EMAIL_TRANSPORT: "resend" })).toEqual({
      ok: false,
      invalidVariables: ["EMAIL_FROM_ADDRESS", "RESEND_API_KEY"],
    });
    expect(
      checkProductionEnv({
        ...VALID,
        EMAIL_TRANSPORT: "resend",
        RESEND_API_KEY: "re_x",
        EMAIL_FROM_ADDRESS: "pas-un-email",
      }),
    ).toEqual({ ok: false, invalidVariables: ["EMAIL_FROM_ADDRESS"] });
    expect(
      checkProductionEnv({
        ...VALID,
        EMAIL_TRANSPORT: "resend",
        RESEND_API_KEY: "re_x",
        EMAIL_FROM_ADDRESS: "envoi@mail.exemple.fr",
      }),
    ).toEqual({ ok: true });
  });

  it("permet le mode allowlist en production pendant la bêta, avec clé, expéditeur et liste (amendement ADR 008)", () => {
    const allowlist = {
      ...VALID,
      EMAIL_TRANSPORT: "allowlist",
      RESEND_API_KEY: "re_cle_de_test",
      EMAIL_FROM_ADDRESS: "envoi@exemple.fr",
      EMAIL_ALLOWLIST: "moi@exemple.fr, @exemple.org",
    };
    expect(checkProductionEnv(allowlist)).toEqual({ ok: true });
    expect(checkProductionEnv({ ...allowlist, EMAIL_ALLOWLIST: " , " })).toEqual({
      ok: false,
      invalidVariables: ["EMAIL_ALLOWLIST"],
    });
    expect(checkProductionEnv({ ...allowlist, RESEND_API_KEY: "", EMAIL_FROM_ADDRESS: "" })).toEqual({
      ok: false,
      invalidVariables: ["EMAIL_FROM_ADDRESS", "RESEND_API_KEY"],
    });
  });

  it("refuse un mode d'envoi inconnu en production", () => {
    expect(checkProductionEnv({ ...VALID, EMAIL_TRANSPORT: "smtp" })).toEqual({
      ok: false,
      invalidVariables: ["EMAIL_TRANSPORT"],
    });
  });

  it("le message d'erreur cite les noms, jamais les valeurs", () => {
    const secretValue = "valeur-secrete-courte";
    expect(() => assertProductionEnv({ ...VALID, CRON_SECRET: "court", BETTER_AUTH_SECRET: secretValue })).toThrow(
      /BETTER_AUTH_SECRET, CRON_SECRET/,
    );
    try {
      assertProductionEnv({ ...VALID, BETTER_AUTH_SECRET: secretValue });
    } catch (e) {
      expect(String(e)).not.toContain(secretValue);
    }
  });
});
