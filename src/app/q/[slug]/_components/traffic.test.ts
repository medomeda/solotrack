import { describe, expect, it } from "vitest";

import { readReferrer, readTraffic, readUtm } from "./traffic";

const ORIGIN = "https://app.example.fr";

describe("readUtm", () => {
  it("lit les cinq paramètres UTM", () => {
    expect(
      readUtm("?utm_source=facebook&utm_medium=social&utm_campaign=rentree&utm_term=coach&utm_content=story&autre=1"),
    ).toEqual({ source: "facebook", medium: "social", campaign: "rentree", term: "coach", content: "story" });
  });

  it("ignore les valeurs vides et renvoie undefined sans UTM", () => {
    expect(readUtm("?utm_source=&utm_medium=%20%20")).toBeUndefined();
    expect(readUtm("")).toBeUndefined();
    expect(readUtm("?utm_campaign=lancement")).toEqual({ campaign: "lancement" });
  });

  it("décode, borne à 100 caractères et retire le caractère nul", () => {
    expect(readUtm("?utm_source=e-mail%20du%20lundi")).toEqual({ source: "e-mail du lundi" });
    expect(readUtm(`?utm_source=${"a".repeat(150)}`)?.source).toHaveLength(100);
    expect(readUtm("?utm_source=fa%00ce")).toEqual({ source: "face" });
  });
});

describe("readReferrer", () => {
  it("garde un référent externe en http(s)", () => {
    expect(readReferrer("https://www.facebook.com/", ORIGIN)).toBe("https://www.facebook.com/");
  });

  it("écarte un référent vide, interne, invalide, trop long ou non web", () => {
    expect(readReferrer("", ORIGIN)).toBeUndefined();
    expect(readReferrer(`${ORIGIN}/q/talent`, ORIGIN)).toBeUndefined();
    expect(readReferrer("pas une adresse", ORIGIN)).toBeUndefined();
    expect(readReferrer("android-app://com.google.android.gm/", ORIGIN)).toBeUndefined();
    expect(readReferrer(`https://exemple.fr/${"a".repeat(600)}`, ORIGIN)).toBeUndefined();
  });
});

describe("readTraffic", () => {
  it("assemble UTM et référent, sans clé vide", () => {
    expect(readTraffic({ search: "?utm_source=instagram", origin: ORIGIN }, "https://l.instagram.com/")).toEqual({
      utm: { source: "instagram" },
      referrer: "https://l.instagram.com/",
    });
    expect(readTraffic({ search: "", origin: ORIGIN }, "")).toEqual({});
  });
});
