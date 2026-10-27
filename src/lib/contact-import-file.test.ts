import { describe, expect, it } from "vitest";

import {
  buildErrorsCsv,
  buildPreview,
  chunkRows,
  decodeImportBuffer,
  emptyReport,
  isValidEmail,
  mapRows,
  mergeReports,
  normalizeHeader,
  type ParseCsvResult,
  parseCsvText,
  reportTotal,
  suggestMapping,
} from "@/lib/contact-import-file";

function parseOk(text: string) {
  const result = parseCsvText(text);
  if (!result.ok) throw new Error(`Analyse refusée : ${result.code}`);
  return result;
}

describe("parseCsvText", () => {
  it("détecte la virgule", () => {
    const result = parseOk("email,prénom\nawa@exemple.fr,Awa\n");
    expect(result.delimiter).toBe(",");
    expect(result.headers).toEqual(["email", "prénom"]);
    expect(result.rows).toEqual([{ line: 2, cells: ["awa@exemple.fr", "Awa"] }]);
  });

  it("détecte le point-virgule", () => {
    const result = parseOk("email;prénom\nawa@exemple.fr;Awa\nmoussa@exemple.fr;Moussa");
    expect(result.delimiter).toBe(";");
    expect(result.rows.map((row) => row.line)).toEqual([2, 3]);
  });

  it("retire le BOM UTF-8", () => {
    const result = parseOk("﻿email;nom\nawa@exemple.fr;Diallo");
    expect(result.headers[0]).toBe("email");
  });

  it("gère les guillemets, séparateurs et retours à la ligne dans une cellule", () => {
    const result = parseOk('email;nom\nawa@exemple.fr;"Diallo; ""Awa""\nseconde ligne"\nb@exemple.fr;Ba');
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0]?.cells[1]).toBe('Diallo; "Awa"\nseconde ligne');
    expect(result.rows[1]?.line).toBe(3);
  });

  it("gère les fins de ligne Windows et ignore les lignes vides en gardant la numérotation", () => {
    const result = parseOk("email\r\na@exemple.fr\r\n\r\nb@exemple.fr\r\n");
    expect(result.rows.map((row) => row.line)).toEqual([2, 4]);
  });

  it("refuse un fichier vide ou blanc", () => {
    expect(parseCsvText("")).toEqual({ ok: false, code: "EMPTY" });
    expect(parseCsvText("  \n ;; \n")).toEqual({ ok: false, code: "EMPTY" });
  });

  it("refuse un fichier d'en-têtes seuls", () => {
    expect(parseCsvText("email;prénom\n")).toEqual({ ok: false, code: "HEADERS_ONLY" });
    expect(parseCsvText("email;prénom\n;\n")).toEqual({ ok: false, code: "HEADERS_ONLY" });
  });

  it("refuse un fichier binaire", () => {
    const result: ParseCsvResult = parseCsvText("%PDF-1.7\u0000\u0001\u0002 stream");
    expect(result).toEqual({ ok: false, code: "NOT_CSV" });
  });

  it("refuse des guillemets non fermés", () => {
    expect(parseCsvText('email;nom\na@exemple.fr;"Diallo\n')).toEqual({ ok: false, code: "MALFORMED" });
  });

  it("accepte une seule colonne", () => {
    const result = parseOk("Email\na@exemple.fr\nb@exemple.fr");
    expect(result.rows).toHaveLength(2);
  });
});

describe("decodeImportBuffer", () => {
  it("lit l'UTF-8 par défaut, BOM compris", () => {
    const bytes = new TextEncoder().encode("﻿prénom");
    expect(decodeImportBuffer(bytes.buffer as ArrayBuffer)).toEqual({ text: "prénom", encoding: "utf-8" });
  });

  it("se replie sur Windows-1252 quand l'UTF-8 est invalide", () => {
    // « prénom » encodé en Windows-1252 : é = 0xE9
    const bytes = new Uint8Array([0x70, 0x72, 0xe9, 0x6e, 0x6f, 0x6d]);
    expect(decodeImportBuffer(bytes.buffer)).toEqual({ text: "prénom", encoding: "windows-1252" });
  });
});

describe("suggestMapping", () => {
  it("reconnaît les en-têtes français", () => {
    expect(suggestMapping(["Prénom", "Nom", "E-mail", "Téléphone"])).toEqual({
      firstName: 0,
      lastName: 1,
      email: 2,
      phone: 3,
    });
  });

  it("reconnaît les en-têtes anglais, sans tenir compte de la casse", () => {
    expect(suggestMapping(["FIRST NAME", "Last Name", "Mail", "Mobile"])).toEqual({
      firstName: 0,
      lastName: 1,
      email: 2,
      phone: 3,
    });
  });

  it("ne confond pas « nom » et « prénom » et laisse null ce qui manque", () => {
    expect(suggestMapping(["prenom", "ville"])).toEqual({ firstName: 0, lastName: null, email: null, phone: null });
  });

  it("normalise accents, casse et ponctuation", () => {
    expect(normalizeHeader(" É-Mail ")).toBe("email");
    expect(normalizeHeader("Téléphone")).toBe("telephone");
  });
});

describe("isValidEmail", () => {
  it("valide et rejette", () => {
    expect(isValidEmail("awa@exemple.fr")).toBe(true);
    expect(isValidEmail(" awa@exemple.fr ")).toBe(true);
    expect(isValidEmail("awa@exemple")).toBe(false);
    expect(isValidEmail("pas un email")).toBe(false);
    expect(isValidEmail("")).toBe(false);
  });
});

describe("mapRows et buildPreview", () => {
  const parsed = parseOk("Prénom;Nom;E-mail\nAwa;Diallo;awa@exemple.fr\nMoussa;Ba;invalide\nSeydou;Sy;\n");
  const mapping = suggestMapping(parsed.headers);

  it("sépare lignes envoyables et rejetées, avec le numéro de ligne d'origine", () => {
    const { valid, rejected } = mapRows(parsed.rows, mapping);
    expect(valid).toEqual([{ line: 2, email: "awa@exemple.fr", firstName: "Awa", lastName: "Diallo" }]);
    expect(rejected).toEqual([
      { line: 3, reason: "E-mail invalide" },
      { line: 4, reason: "E-mail manquant" },
    ]);
  });

  it("construit un aperçu limité à 5 lignes", () => {
    const rows = Array.from({ length: 12 }, (_, i) => ({ line: i + 2, cells: [`u${i}@exemple.fr`] }));
    const preview = buildPreview(rows, { email: 0, firstName: null, lastName: null, phone: null });
    expect(preview).toHaveLength(5);
    expect(preview[0]?.line).toBe(2);
  });
});

describe("chunkRows", () => {
  it("découpe 5000 lignes en 10 lots de 500", () => {
    const rows = Array.from({ length: 5000 }, (_, i) => i);
    const batches = chunkRows(rows);
    expect(batches).toHaveLength(10);
    expect(batches.every((batch) => batch.length === 500)).toBe(true);
  });

  it("garde un dernier lot partiel et accepte une liste vide", () => {
    expect(chunkRows(Array.from({ length: 501 }, (_, i) => i)).map((b) => b.length)).toEqual([500, 1]);
    expect(chunkRows([])).toEqual([]);
  });

  it("refuse une taille invalide", () => {
    expect(() => chunkRows([1], 0)).toThrow(RangeError);
  });
});

describe("mergeReports", () => {
  it("additionne et conserve l'invariant créés + doublons + erreurs = lignes", () => {
    const a = { created: 400, duplicates: 90, errors: [{ line: 30, reason: "E-mail invalide" }] }; // 491 lignes
    const b = { created: 7, duplicates: 1, errors: [{ line: 12, reason: "E-mail invalide" }] }; // 9 lignes
    const merged = mergeReports(a, b, emptyReport());
    expect(merged.created).toBe(407);
    expect(merged.duplicates).toBe(91);
    expect(merged.errors.map((e) => e.line)).toEqual([12, 30]);
    expect(reportTotal(merged)).toBe(reportTotal(a) + reportTotal(b));
    expect(reportTotal(merged)).toBe(500);
  });
});

describe("buildErrorsCsv", () => {
  it("produit BOM, séparateur « ; » et échappement des guillemets", () => {
    const csv = buildErrorsCsv([{ line: 4, reason: 'E-mail "invalide"; ligne 4' }]);
    expect(csv.startsWith("﻿Ligne;Motif\r\n")).toBe(true);
    expect(csv).toContain('4;"E-mail ""invalide""; ligne 4"');
  });

  it("neutralise les formules", () => {
    const csv = buildErrorsCsv([{ line: 2, reason: "=HYPERLINK(1)" }]);
    expect(csv).toContain("2;'=HYPERLINK(1)");
  });
});
