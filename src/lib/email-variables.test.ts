import { describe, expect, it } from "vitest";

import { cleanPunctuation, findForbiddenTokens, resolveFirstName, resolveSubject } from "@/lib/email-variables";

describe("variable prénom", () => {
  it("prénom, sinon valeur de remplacement, sinon vide (espaces et accents)", () => {
    expect(resolveFirstName("Aïcha", "ami")).toBe("Aïcha");
    expect(resolveFirstName("  Élodie \n", "ami")).toBe("Élodie");
    expect(resolveFirstName(null, "ami")).toBe("ami");
    expect(resolveFirstName("   ", "ami")).toBe("ami");
    expect(resolveFirstName("", "")).toBe("");
    expect(resolveFirstName(undefined, undefined)).toBe("");
  });

  it("nettoie la ponctuation : « Bonjour , » devient « Bonjour, »", () => {
    expect(cleanPunctuation("Bonjour , ravie !")).toBe("Bonjour, ravie !");
    expect(cleanPunctuation("Bonjour  ,")).toBe("Bonjour,");
    expect(cleanPunctuation("Merci .")).toBe("Merci.");
  });

  it("conserve l'espace devant ; : ! ? (typographie française)", () => {
    expect(cleanPunctuation("Bonjour , une question ?")).toBe("Bonjour, une question ?");
    expect(cleanPunctuation("Au programme : trois ateliers ; une date !")).toBe(
      "Au programme : trois ateliers ; une date !",
    );
    expect(cleanPunctuation("Bonjour  !")).toBe("Bonjour !");
  });

  it("objet sans prénom : la virgule se recolle, les autres signes gardent leur espace", () => {
    expect(resolveSubject("Bonjour {{prenom}}, une question ?", null, "")).toBe("Bonjour, une question ?");
    expect(resolveSubject("Bonjour {{prenom}} !", null, "")).toBe("Bonjour !");
    expect(resolveSubject("Bonjour {{prenom}} !", "Awa", "")).toBe("Bonjour Awa !");
  });

  it("objet : jeton remplacé, sans retour à la ligne, valeur vide sans trace du jeton", () => {
    expect(resolveSubject("Bonjour {{prenom}}, la newsletter", "Awa", "")).toBe("Bonjour Awa, la newsletter");
    expect(resolveSubject("Bonjour {{prenom}}, la newsletter", null, "")).toBe("Bonjour, la newsletter");
    expect(resolveSubject("Salut {{prenom}}", "Awa\r\nBcc: x@y.fr", "")).not.toMatch(/[\r\n]/);
    expect(resolveSubject("{{prenom}}", null, "")).not.toContain("{{");
  });

  it("seul {{prenom}} est autorisé dans l'objet", () => {
    expect(findForbiddenTokens("Salut {{prenom}}")).toEqual([]);
    expect(findForbiddenTokens("Salut {{nom}} et {{ prenom }}")).toEqual(["{{nom}}", "{{ prenom }}"]);
  });
});
