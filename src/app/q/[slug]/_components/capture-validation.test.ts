import { describe, expect, it } from "vitest";

import { type CaptureValues, OTHER_CHOICE, validateCapture } from "./capture-validation";

const heardFrom = { enabled: true, options: ["Instagram", "Bouche-à-oreille"], allowOther: true };
const disabled = { enabled: false, options: [], allowOther: false };

function values(overrides: Partial<CaptureValues> = {}): CaptureValues {
  return {
    firstName: "",
    email: "awa@exemple.fr",
    consent: false,
    heardFromChoice: "",
    heardFromOther: "",
    ...overrides,
  };
}

describe("validateCapture", () => {
  it("e-mail seul : valide, consentement non donné par défaut, normalisé comme dans le CRM", () => {
    expect(validateCapture(values({ email: "  Awa@Exemple.FR " }), disabled)).toEqual({
      ok: true,
      data: { email: "awa@exemple.fr", consent: false },
    });
  });

  it("e-mail manquant ou invalide : message en français", () => {
    const empty = validateCapture(values({ email: " " }), disabled);
    expect(empty.ok).toBe(false);
    if (!empty.ok) expect(empty.errors.email).toMatch(/adresse e-mail/);
    const invalid = validateCapture(values({ email: "awa@" }), disabled);
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.errors.email).toMatch(/n'est pas valide/);
  });

  it("prénom facultatif, rogné, borné à 100 caractères", () => {
    const ok = validateCapture(values({ firstName: "  Awa ", consent: true }), disabled);
    expect(ok).toEqual({ ok: true, data: { email: "awa@exemple.fr", firstName: "Awa", consent: true } });
    expect(validateCapture(values({ firstName: "a".repeat(101) }), disabled).ok).toBe(false);
  });

  it("« Comment nous avez-vous connu ? » : un choix proposé est transmis", () => {
    const outcome = validateCapture(values({ heardFromChoice: "Instagram" }), heardFrom);
    expect(outcome.ok && outcome.data.heardFrom).toBe("Instagram");
  });

  it("« Autre » : le texte précisé est transmis, vide = rien", () => {
    const other = validateCapture(values({ heardFromChoice: OTHER_CHOICE, heardFromOther: " Un podcast " }), heardFrom);
    expect(other.ok && other.data.heardFrom).toBe("Un podcast");
    const blank = validateCapture(values({ heardFromChoice: OTHER_CHOICE }), heardFrom);
    expect(blank.ok && "heardFrom" in blank.data).toBe(false);
  });

  it("question désactivée, choix inconnu ou « Autre » non prévu : rien n'est transmis", () => {
    expect(validateCapture(values({ heardFromChoice: "Instagram" }), disabled)).toMatchObject({ ok: true });
    const unknown = validateCapture(values({ heardFromChoice: "TikTok" }), heardFrom);
    expect(unknown.ok && "heardFrom" in unknown.data).toBe(false);
    const noOther = validateCapture(values({ heardFromChoice: OTHER_CHOICE, heardFromOther: "Un podcast" }), {
      ...heardFrom,
      allowOther: false,
    });
    expect(noOther.ok && "heardFrom" in noOther.data).toBe(false);
  });
});
