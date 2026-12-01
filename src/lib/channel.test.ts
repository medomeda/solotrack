// Règle de canal (ADR 007) : fonction pure, priorité, alias, casse, accents, valeurs inconnues.
import { describe, expect, it } from "vitest";

import { ACQUISITION_CHANNELS } from "@/db/constants";
import {
  CHANNEL_ALIASES,
  channelOfQuizActivity,
  normalizeCampaign,
  normalizeToken,
  resolveChannel,
  resolveObservedChannel,
  toAcquisitionChannel,
} from "@/lib/channel";
import { CHANNEL_LABELS, channelLabel } from "@/lib/labels";

const OWN = ["app.exemple.fr"];

describe("normalizeToken", () => {
  it("minuscules, sans accents, espaces repliés, `_` et `+` en espace", () => {
    expect(normalizeToken("  FaceBook ")).toBe("facebook");
    expect(normalizeToken("Bouche  à_oreille")).toBe("bouche a oreille");
    expect(normalizeToken("whats+app")).toBe("whats app");
    expect(normalizeToken("Élève Ça")).toBe("eleve ca");
  });

  it("entrées vides ou absentes : chaîne vide ; entrée énorme : bornée", () => {
    expect(normalizeToken(null)).toBe("");
    expect(normalizeToken(undefined)).toBe("");
    expect(normalizeToken("   ")).toBe("");
    expect(normalizeToken("a".repeat(100_000)).length).toBeLessThanOrEqual(200);
  });
});

describe("normalizeCampaign", () => {
  it("minuscules, sans accents, séparateurs en tirets", () => {
    expect(normalizeCampaign("Reconversion octobre")).toBe("reconversion-octobre");
    expect(normalizeCampaign("  Été_2026 / Lancement!! ")).toBe("ete-2026-lancement");
    expect(normalizeCampaign("déjà-vu")).toBe("deja-vu");
  });

  it("vide, séparateurs seuls ou absent : null", () => {
    expect(normalizeCampaign(null)).toBeNull();
    expect(normalizeCampaign("")).toBeNull();
    expect(normalizeCampaign(" -- __ ")).toBeNull();
  });

  it("100 caractères au plus, sans tiret final, idempotent", () => {
    const long = normalizeCampaign(`${"a".repeat(99)} bbb`);
    expect(long).toBe("a".repeat(99));
    expect(normalizeCampaign("x".repeat(500))?.length).toBe(100);
    expect(normalizeCampaign(normalizeCampaign("Reconversion octobre"))).toBe("reconversion-octobre");
  });
});

describe("resolveChannel : utm_source", () => {
  it.each(["fb", "Facebook", " FACEBOOK ", "facebook.com", "face", "fb.com"])("« %s » donne Facebook", (source) => {
    expect(resolveChannel({ utmSource: source })).toEqual({
      channel: "facebook",
      basis: "utm_source",
      isDeclared: false,
    });
  });

  it("alias courants de chaque canal", () => {
    const cases: [string, string][] = [
      ["ig", "instagram"],
      ["insta", "instagram"],
      ["wa", "whatsapp"],
      ["whatsapp.com", "whatsapp"],
      ["Whats App", "whatsapp"],
      ["newsletter", "email"],
      ["E-mail", "email"],
      ["courriel", "email"],
      ["lnkd.in", "linkedin"],
      ["yt", "youtube"],
      ["youtu.be", "youtube"],
      ["tik tok", "tiktok"],
      ["Google", "search"],
      ["bing", "search"],
      ["Bouche à oreille", "referral"],
      ["parrainage", "referral"],
    ];
    for (const [source, channel] of cases) expect(resolveChannel({ utmSource: source }).channel, source).toBe(channel);
  });

  it("chaque jeton de la table d'alias est reconnu", () => {
    for (const [channel, { tokens }] of Object.entries(CHANNEL_ALIASES)) {
      for (const token of tokens) expect(resolveChannel({ utmSource: token }).channel, token).toBe(channel);
    }
  });

  it("source inconnue : Autre (jamais une ligne par valeur inventée)", () => {
    expect(resolveChannel({ utmSource: "n'importe-quoi" })).toEqual({
      channel: "other",
      basis: "unknown_source",
      isDeclared: false,
    });
    expect(resolveChannel({ utmSource: "<script>alert(1)</script>" }).channel).toBe("other");
    expect(resolveChannel({ utmSource: "x".repeat(50_000) }).channel).toBe("other");
  });

  it("source inconnue mais medium reconnu : le canal du medium", () => {
    expect(resolveChannel({ utmSource: "brevo", utmMedium: "email" })).toEqual({
      channel: "email",
      basis: "utm_medium",
      isDeclared: false,
    });
    expect(resolveChannel({ utmSource: "brevo", utmMedium: "social" }).channel).toBe("other");
  });

  it("source reconnue : le medium n'est pas consulté", () => {
    expect(resolveChannel({ utmSource: "facebook", utmMedium: "email" }).channel).toBe("facebook");
  });
});

describe("resolveChannel : utm_medium seul, référent, déclaration, direct", () => {
  it("medium reconnu sans source (précision ADR 007) ; medium ambigu ignoré", () => {
    expect(resolveChannel({ utmMedium: "Email" })).toEqual({
      channel: "email",
      basis: "utm_medium",
      isDeclared: false,
    });
    expect(resolveChannel({ utmMedium: "organic" }).channel).toBe("search");
    expect(resolveChannel({ utmMedium: "social" }).channel).toBe("direct");
    expect(resolveChannel({ utmMedium: "cpc", referrerHost: "l.facebook.com" }).channel).toBe("facebook");
  });

  it("référent reconnu : égalité ou sous-domaine, www retiré", () => {
    expect(resolveChannel({ referrerHost: "l.facebook.com" })).toEqual({
      channel: "facebook",
      basis: "referrer",
      isDeclared: false,
    });
    expect(resolveChannel({ referrerHost: "WWW.Instagram.com" }).channel).toBe("instagram");
    expect(resolveChannel({ referrerHost: "business.facebook.com" }).channel).toBe("facebook");
    expect(resolveChannel({ referrerHost: "wa.me" }).channel).toBe("whatsapp");
    expect(resolveChannel({ referrerHost: "vm.tiktok.com" }).channel).toBe("tiktok");
    expect(resolveChannel({ referrerHost: "duckduckgo.com" }).channel).toBe("search");
  });

  it("moteurs Google par motif, sans confusion", () => {
    for (const host of ["google.fr", "www.google.com", "google.co.uk", "google.com.br"]) {
      expect(resolveChannel({ referrerHost: host }).channel, host).toBe("search");
    }
    expect(resolveChannel({ referrerHost: "google.evil.com" }).channel).toBe("website");
    expect(resolveChannel({ referrerHost: "notgoogle.com" }).channel).toBe("website");
  });

  it("hôte le plus spécifique : mail.google.com est de l'e-mail, pas de la recherche", () => {
    expect(resolveChannel({ referrerHost: "mail.google.com" }).channel).toBe("email");
    expect(resolveChannel({ referrerHost: "search.yahoo.com" }).channel).toBe("search");
    expect(resolveChannel({ referrerHost: "mail.yahoo.com" }).channel).toBe("email");
  });

  it("hôte inconnu : Site web", () => {
    expect(resolveChannel({ referrerHost: "blog.exemple.org" })).toEqual({
      channel: "website",
      basis: "unknown_referrer",
      isDeclared: false,
    });
  });

  it("hôte de la plateforme ignoré (retombe sur la déclaration, puis le lien direct)", () => {
    expect(resolveChannel({ referrerHost: "app.exemple.fr", ownHosts: OWN })).toMatchObject({ channel: "direct" });
    expect(resolveChannel({ referrerHost: "WWW.APP.exemple.fr", ownHosts: OWN }).channel).toBe("direct");
    expect(resolveChannel({ referrerHost: "app.exemple.fr", heardFrom: "Facebook", ownHosts: OWN })).toMatchObject({
      channel: "facebook",
      isDeclared: true,
    });
    // sans ownHosts, la même valeur est un site web
    expect(resolveChannel({ referrerHost: "app.exemple.fr" }).channel).toBe("website");
  });

  it("« connu par » : déclaré, égalité ou mot entier", () => {
    expect(resolveChannel({ heardFrom: "Facebook" })).toEqual({
      channel: "facebook",
      basis: "heard_from",
      isDeclared: true,
    });
    expect(resolveChannel({ heardFrom: "Sur Facebook" }).channel).toBe("facebook");
    expect(resolveChannel({ heardFrom: "Par e-mail, merci" }).channel).toBe("email");
    expect(resolveChannel({ heardFrom: "Le bouche à oreille" }).channel).toBe("referral");
    expect(resolveChannel({ heardFrom: "Un ami" }).channel).toBe("referral");
  });

  it("« connu par » ambigu (plusieurs canaux), inconnu ou « Autre » : lien direct, non déclaré", () => {
    for (const heardFrom of ["Facebook ou Instagram", "Autre", "Je ne sais plus", "", "   ", null]) {
      expect(resolveChannel({ heardFrom }), String(heardFrom)).toEqual({
        channel: "direct",
        basis: "direct",
        isDeclared: false,
      });
    }
    // pas de reconnaissance dans un mot : « amitié » n'est pas « ami »
    expect(resolveChannel({ heardFrom: "amitié" }).channel).toBe("direct");
  });

  it("rien du tout : lien direct", () => {
    expect(resolveChannel({})).toEqual({ channel: "direct", basis: "direct", isDeclared: false });
    expect(resolveChannel({ utmSource: "  ", utmMedium: null, referrerHost: "", heardFrom: undefined }).channel).toBe(
      "direct",
    );
  });
});

describe("priorité UTM > référent > connu par > lien direct", () => {
  const all = { utmSource: "whatsapp", referrerHost: "l.facebook.com", heardFrom: "Instagram" };
  it("source l'emporte sur tout", () => expect(resolveChannel(all).channel).toBe("whatsapp"));
  it("sans source : le référent l'emporte sur la déclaration", () => {
    expect(resolveChannel({ ...all, utmSource: undefined }).channel).toBe("facebook");
  });
  it("sans source ni référent : la déclaration", () => {
    expect(resolveChannel({ heardFrom: "Instagram" })).toMatchObject({ channel: "instagram", isDeclared: true });
  });
  it("source inconnue : même avec un référent, c'est Autre (règle 2 avant la 4)", () => {
    expect(resolveChannel({ utmSource: "zzz", referrerHost: "l.facebook.com" }).channel).toBe("other");
  });
});

describe("resolveObservedChannel", () => {
  it("ignore « connu par » et ne renvoie jamais isDeclared", () => {
    const input = { heardFrom: "Facebook" } as Parameters<typeof resolveObservedChannel>[0];
    expect(resolveObservedChannel(input)).toEqual({ channel: "direct", basis: "direct", isDeclared: false });
    expect(resolveObservedChannel({ utmSource: "fb" }).channel).toBe("facebook");
  });
});

describe("libellés et lecture défensive", () => {
  it("un libellé français par canal de la liste fermée", () => {
    expect(Object.keys(CHANNEL_LABELS).sort()).toEqual([...ACQUISITION_CHANNELS].sort());
    expect(CHANNEL_LABELS).toMatchObject({
      email: "E-mail",
      search: "Recherche",
      direct: "Lien direct",
      website: "Site web",
    });
  });

  it("NULL -> Non attribué ; valeur inconnue -> Autre", () => {
    expect(channelLabel(null)).toBe("Non attribué");
    expect(channelLabel("facebook")).toBe("Facebook");
    expect(channelLabel("inconnu")).toBe("Autre");
    expect(toAcquisitionChannel(null)).toBeNull();
    expect(toAcquisitionChannel("inconnu")).toBe("other");
    expect(toAcquisitionChannel("tiktok")).toBe("tiktok");
  });

  it("channelOfQuizActivity : canal stocké prioritaire", () => {
    expect(channelOfQuizActivity({ channel: "whatsapp", channelDeclared: true, campaign: "lancement" })).toEqual({
      channel: "whatsapp",
      isDeclared: true,
      campaign: "lancement",
    });
  });

  it("channelOfQuizActivity : ancienne Activité sans canal, résolue depuis utm, référent et déclaration", () => {
    expect(
      channelOfQuizActivity({
        utm: { source: "FB", campaign: "Reconversion Octobre" },
        referrerHost: null,
        heardFrom: null,
      }),
    ).toEqual({ channel: "facebook", isDeclared: false, campaign: "reconversion-octobre" });
    expect(channelOfQuizActivity({ utm: null, referrerHost: "l.instagram.com" })).toMatchObject({
      channel: "instagram",
    });
    expect(channelOfQuizActivity({ utm: null, referrerHost: null, heardFrom: "Facebook" })).toMatchObject({
      channel: "facebook",
      isDeclared: true,
    });
    expect(channelOfQuizActivity({})).toEqual({ channel: "direct", isDeclared: false, campaign: null });
  });

  it("channelOfQuizActivity : métadonnées illisibles, jamais d'exception", () => {
    for (const metadata of [null, undefined, "texte", 42, [], { channel: "rouge", utm: "x", referrerHost: 7 }]) {
      expect(() => channelOfQuizActivity(metadata)).not.toThrow();
      expect(channelOfQuizActivity(metadata).channel).toBe("direct");
    }
  });
});
