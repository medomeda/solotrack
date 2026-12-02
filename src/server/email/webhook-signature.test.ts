import { describe, expect, it } from "vitest";

import { computeSvixSignature, verifySvixSignature } from "@/server/email/webhook-signature";

// Vecteur fixe (valeur recalculée avec openssl dgst -sha256 -mac HMAC) : secret whsec_ + base64("0123456789abcdef"), identifiant, horodatage et corps connus
const SECRET = `whsec_${Buffer.from("0123456789abcdef").toString("base64")}`;
const ID = "msg_2LJ3Yxample";
const TS = "1796119200";
const BODY = '{"type":"email.delivered","data":{"email_id":"abc"}}';
const NOW_MS = Number(TS) * 1000;

describe("signature Svix", () => {
  it("vecteur fixe : HMAC-SHA256 de « id.horodatage.corps » en base64", () => {
    expect(computeSvixSignature(SECRET, ID, TS, BODY)).toBe("IQCLyTpV6GeYAEIhXmQkwq6ITZH6d/YiEI9HRX2dnVg=");
  });

  const sign = (body = BODY) => `v1,${computeSvixSignature(SECRET, ID, TS, body)}`;
  const verify = (over: Partial<Parameters<typeof verifySvixSignature>[0]> = {}) =>
    verifySvixSignature({
      secret: SECRET,
      id: ID,
      timestamp: TS,
      signatureHeader: sign(),
      body: BODY,
      nowMs: NOW_MS,
      ...over,
    });

  it("signature valide acceptée ; deux signatures (rotation) : une bonne suffit", () => {
    expect(verify()).toBe(true);
    expect(verify({ signatureHeader: `v1,AAAA ${sign()}` })).toBe(true);
  });

  it("calculée sur le corps BRUT : un octet de différence est refusé", () => {
    expect(verify({ body: `${BODY} ` })).toBe(false);
    expect(verify({ body: BODY.replace("abc", "abd") })).toBe(false);
  });

  it("en-têtes absents, signature invalide, version inconnue, mauvais secret : refusé", () => {
    expect(verify({ id: null })).toBe(false);
    expect(verify({ timestamp: null })).toBe(false);
    expect(verify({ signatureHeader: null })).toBe(false);
    expect(verify({ signatureHeader: "v1,AAAA" })).toBe(false);
    expect(verify({ signatureHeader: sign().replace("v1,", "v2,") })).toBe(false);
    expect(verify({ secret: `whsec_${Buffer.from("autre-secret-0123").toString("base64")}` })).toBe(false);
    expect(verify({ secret: "" })).toBe(false);
  });

  it("horodatage à plus de 5 minutes (passé ou futur) ou illisible : refusé", () => {
    expect(verify({ nowMs: NOW_MS + 299_000 })).toBe(true);
    expect(verify({ nowMs: NOW_MS + 301_000 })).toBe(false);
    expect(verify({ nowMs: NOW_MS - 301_000 })).toBe(false);
    expect(verify({ timestamp: "abc" })).toBe(false);
  });
});
