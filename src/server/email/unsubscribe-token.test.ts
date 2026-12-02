import { afterEach, describe, expect, it } from "vitest";

import { NIL_UUID, signUnsubscribeToken, verifyUnsubscribeToken } from "@/server/email/unsubscribe-token";

const payload = {
  workspaceId: "11111111-1111-4111-8111-111111111111",
  contactId: "22222222-2222-4222-8222-222222222222",
  messageId: "33333333-3333-4333-8333-333333333333",
};
const ORIGINAL = process.env.UNSUBSCRIBE_SECRET;
afterEach(() => {
  process.env.UNSUBSCRIBE_SECRET = ORIGINAL;
});

describe("jeton de désinscription", () => {
  it("aller-retour : la charge signée est restituée", () => {
    const token = signUnsubscribeToken(payload);
    expect(token).toMatch(/^v1\.[\w-]+\.[\w-]+$/);
    expect(verifyUnsubscribeToken(token)).toEqual(payload);
  });

  it("falsifié, tronqué, autre format, vide : null sans exception", () => {
    const token = signUnsubscribeToken(payload);
    const [v, body, sig] = token.split(".") as [string, string, string];
    const otherBody = signUnsubscribeToken({ ...payload, contactId: NIL_UUID }).split(".")[1] as string;
    for (const bad of [
      `${v}.${otherBody}.${sig}`, // charge d'un autre jeton, signature d'origine
      `${v}.${body}.${sig.slice(0, -2)}x`,
      `${v}.${body}`,
      `v2.${body}.${sig}`,
      "",
      "n'importe quoi",
      "a".repeat(5000),
    ]) {
      expect(verifyUnsubscribeToken(bad)).toBeNull();
    }
  });

  it("jeton signé avec une autre clé : refusé (rotation)", () => {
    const token = signUnsubscribeToken(payload);
    process.env.UNSUBSCRIBE_SECRET = "une-autre-cle-secrete-0123456789abcdef";
    expect(verifyUnsubscribeToken(token)).toBeNull();
  });

  it("fail secure : clé absente ou trop courte = erreur à la signature, null à la vérification", () => {
    const token = signUnsubscribeToken(payload);
    delete process.env.UNSUBSCRIBE_SECRET;
    expect(() => signUnsubscribeToken(payload)).toThrow();
    expect(verifyUnsubscribeToken(token)).toBeNull();
    process.env.UNSUBSCRIBE_SECRET = "court";
    expect(() => signUnsubscribeToken(payload)).toThrow();
  });
});
