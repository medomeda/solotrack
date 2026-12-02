import { describe, expect, it } from "vitest";

import { exclusionReason, isEligible, isSendableEmail, resolveMarketingState } from "@/lib/marketing-eligibility";

const NOW = new Date("2026-12-01T10:00:00Z");

describe("resolveMarketingState", () => {
  it.each([
    ["granted", null, "valid"],
    ["unknown", null, "unknown"],
    ["withdrawn", null, "unsubscribed"],
    ["granted", NOW, "unreachable"],
    ["unknown", NOW, "unreachable"],
    // Le refus exprès prime sur l'injoignable
    ["withdrawn", NOW, "unsubscribed"],
    // Valeur inattendue : fail secure
    ["n'importe quoi", null, "unknown"],
  ] as const)("%s, injoignable %s -> %s", (consentStatus, unreachableAt, expected) => {
    expect(resolveMarketingState({ consentStatus, unreachableAt })).toBe(expected);
  });
});

describe("règle d'éligibilité", () => {
  const base = { consentStatus: "granted", unreachableAt: null, email: "a@b.fr" };

  it("seul un consentement valide, joignable, à l'adresse valide est éligible", () => {
    expect(isEligible(base)).toBe(true);
    expect(exclusionReason({ ...base, consentStatus: "unknown" })).toBe("unknown_consent");
    expect(exclusionReason({ ...base, consentStatus: "withdrawn" })).toBe("unsubscribed");
    expect(exclusionReason({ ...base, unreachableAt: NOW })).toBe("unreachable");
    expect(exclusionReason({ ...base, email: "pas-un-email" })).toBe("invalid_email");
    // L'état prime sur l'adresse
    expect(exclusionReason({ ...base, consentStatus: "unknown", email: "x" })).toBe("unknown_consent");
  });

  it.each(["a@b", "@b.fr", "a b@c.fr", "a@@b.fr", ""])("adresse non envoyable : %j", (email) => {
    expect(isSendableEmail(email)).toBe(false);
  });
  it("adresse de plus de 254 caractères refusée", () => {
    expect(isSendableEmail(`${"a".repeat(250)}@b.fr`)).toBe(false);
  });
});
