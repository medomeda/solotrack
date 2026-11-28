import { describe, expect, it } from "vitest";

import { toWhatsAppNumber } from "./contact-format";

describe("toWhatsAppNumber", () => {
  it("numéro international (+ ou 00) : chiffres seuls, séparateurs retirés", () => {
    expect(toWhatsAppNumber("+33 6 01 02 03 04")).toBe("33601020304");
    expect(toWhatsAppNumber("+225 07.08.09.10.11")).toBe("2250708091011");
    expect(toWhatsAppNumber("00221 77-123-45-67")).toBe("221771234567");
    expect(toWhatsAppNumber("+1 (415) 555-0100")).toBe("14155550100");
  });

  it("numéro national à 10 chiffres commençant par 0 : lu comme français", () => {
    expect(toWhatsAppNumber("06 01 02 03 04")).toBe("33601020304");
    expect(toWhatsAppNumber("0601020304")).toBe("33601020304");
  });

  it("numéro inexploitable : null", () => {
    expect(toWhatsAppNumber(null)).toBeNull();
    expect(toWhatsAppNumber("")).toBeNull();
    expect(toWhatsAppNumber("601020304")).toBeNull();
    expect(toWhatsAppNumber("+33")).toBeNull();
    expect(toWhatsAppNumber("+0 601 020 304")).toBeNull();
    expect(toWhatsAppNumber("06 01 02 03 04 ext 2")).toBeNull();
    expect(toWhatsAppNumber("+33 6 01 02 03 04 05 06 07 08")).toBeNull();
  });
});
