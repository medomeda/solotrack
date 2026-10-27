import { describe, expect, it } from "vitest";

import { buildCsv, csvTextCell, EXPORT_HEADERS, escapeCsvField, neutralizeFormula } from "./contact-export";

describe("neutralizeFormula (I-26)", () => {
  it.each(["=1+1", "+33612345678", "-2", "@SUM(A1)", "\tx", "\rx"])("préfixe %j d'une apostrophe", (value) => {
    expect(neutralizeFormula(value)).toBe(`'${value}`);
  });

  it("laisse intactes les valeurs ordinaires, y compris un signe au milieu", () => {
    expect(neutralizeFormula("Hélène")).toBe("Hélène");
    expect(neutralizeFormula("a=b")).toBe("a=b");
    expect(neutralizeFormula("")).toBe("");
  });
});

describe("escapeCsvField (RFC 4180)", () => {
  it("double les guillemets et entoure le champ", () => {
    expect(escapeCsvField('Il a dit "bonjour"')).toBe('"Il a dit ""bonjour"""');
  });

  it("entoure les champs contenant « ; », « , » ou un saut de ligne", () => {
    expect(escapeCsvField("a;b")).toBe('"a;b"');
    expect(escapeCsvField("a,b")).toBe('"a,b"');
    expect(escapeCsvField("a\nb")).toBe('"a\nb"');
    expect(escapeCsvField("a\r\nb")).toBe('"a\r\nb"');
  });

  it("ne modifie pas un champ simple", () => {
    expect(escapeCsvField("simple")).toBe("simple");
  });
});

describe("csvTextCell", () => {
  it("neutralise puis échappe, et traite null comme vide", () => {
    expect(csvTextCell('=A1;"x"')).toBe(`"'=A1;""x"""`);
    expect(csvTextCell(null)).toBe("");
  });
});

describe("buildCsv", () => {
  it("commence par le BOM UTF-8, les en-têtes français séparés par « ; » et finit par CRLF", () => {
    const csv = buildCsv([["a", "b"]]);
    expect(csv.startsWith("﻿")).toBe(true);
    expect(csv).toBe(`﻿${EXPORT_HEADERS.join(";")}\r\na;b\r\n`);
    expect(EXPORT_HEADERS.join(";")).toBe("Prénom;Nom;E-mail;Téléphone;Type;Étape;Origine;Étiquettes;Score;Créé le");
  });
});
