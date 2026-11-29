import { describe, expect, it } from "vitest";

import type { PublicQuizCapture } from "@/lib/quiz-engine";

import {
  type CaptureValues,
  captureCopyOf,
  emptyCaptureValues,
  fieldOrder,
  OTHER_CHOICE,
  toCaptureInput,
  validateCapture,
} from "./capture-validation";

const TEXT_FIELD = "0b6f2a3c-1d4e-4f5a-8b6c-7d8e9f0a1b2c";
const CHOICE_FIELD = "1c7a3b4d-2e5f-4a6b-9c7d-8e9f0a1b2c3d";

function capture(overrides: Partial<PublicQuizCapture> = {}): PublicQuizCapture {
  return {
    mode: "before_result",
    text: "",
    consentLabel: "J'accepte de recevoir des conseils par e-mail.",
    fields: { firstName: "optional", lastName: "hidden", phone: "hidden" },
    extraFields: [],
    heardFrom: { enabled: true, options: ["Instagram", "Bouche-à-oreille"], allowOther: true },
    ...overrides,
  };
}

const withExtras = capture({
  fields: { firstName: "required", lastName: "optional", phone: "optional" },
  extraFields: [
    { id: TEXT_FIELD, label: "Votre objectif", required: false, type: "text" },
    {
      id: CHOICE_FIELD,
      label: "Votre situation",
      required: true,
      type: "choice",
      options: ["Salariée", "Indépendante"],
    },
  ],
});

function values(overrides: Partial<CaptureValues> = {}): CaptureValues {
  return { ...emptyCaptureValues(), email: "awa@exemple.fr", ...overrides };
}

describe("validateCapture", () => {
  it("e-mail seul : valide, consentement non donné par défaut, normalisé comme dans le CRM", () => {
    const outcome = validateCapture(values({ email: "  Awa@Exemple.FR " }), capture());
    expect(outcome).toEqual({ ok: true, contact: { email: "awa@exemple.fr", consent: false } });
  });

  it("e-mail vide ou invalide : message selon le moment de la capture", () => {
    const before = validateCapture(values({ email: "" }), capture());
    expect(before).toEqual({
      ok: false,
      errors: { email: "Indiquez votre adresse e-mail pour découvrir votre profil." },
    });
    const after = validateCapture(values({ email: "" }), capture({ mode: "after_result_optional" }));
    expect(after).toEqual({ ok: false, errors: { email: "Indiquez votre adresse e-mail." } });
    const invalid = validateCapture(values({ email: "awa@" }), capture());
    expect(invalid.ok).toBe(false);
    if (!invalid.ok) expect(invalid.errors.email).toMatch(/n'est pas valide/);
  });

  it("champs obligatoires et champs complémentaires : une erreur par champ, en français", () => {
    const outcome = validateCapture(values({ phone: "12" }), withExtras);
    expect(outcome).toEqual({
      ok: false,
      errors: {
        firstName: "Indiquez votre prénom.",
        phone: "Ce numéro de téléphone n'est pas valide.",
        [`extra:${CHOICE_FIELD}`]: "Répondez à « Votre situation ».",
      },
    });
  });

  it("formulaire complet : coordonnées rognées, champs complémentaires dans l'ordre, vides omis", () => {
    const outcome = validateCapture(
      values({
        firstName: " Awa ",
        lastName: "Diallo",
        phone: "06 12 34 56 78",
        consent: true,
        extra: { [CHOICE_FIELD]: "Indépendante", [TEXT_FIELD]: "  " },
      }),
      withExtras,
    );
    expect(outcome).toEqual({
      ok: true,
      contact: {
        email: "awa@exemple.fr",
        consent: true,
        firstName: "Awa",
        lastName: "Diallo",
        phone: "06 12 34 56 78",
        extraFields: [{ fieldId: CHOICE_FIELD, value: "Indépendante" }],
      },
    });
  });

  it("un champ masqué n'est jamais transmis, même rempli (formulaire réutilisé)", () => {
    const input = toCaptureInput(values({ lastName: "Diallo", phone: "0612345678" }), capture());
    expect(input).toEqual({ email: "awa@exemple.fr", consent: false });
  });

  it("« Comment nous avez-vous connu ? » : choix, « Autre » précisé, ignoré si désactivée", () => {
    const choice = validateCapture(values({ heardFromChoice: "Instagram" }), capture());
    expect(choice.ok && choice.contact.heardFrom).toBe("Instagram");
    const other = validateCapture(values({ heardFromChoice: OTHER_CHOICE, heardFromOther: " Un salon " }), capture());
    expect(other.ok && other.contact.heardFrom).toBe("Un salon");
    const otherEmpty = validateCapture(values({ heardFromChoice: OTHER_CHOICE }), capture());
    expect(otherEmpty.ok && otherEmpty.contact.heardFrom).toBeUndefined();
    const disabled = validateCapture(
      values({ heardFromChoice: "Instagram" }),
      capture({ heardFrom: { enabled: false, options: [], allowOther: false } }),
    );
    expect(disabled.ok && disabled.contact.heardFrom).toBeUndefined();
    const notAllowed = validateCapture(
      values({ heardFromChoice: OTHER_CHOICE, heardFromOther: "Salon" }),
      capture({ heardFrom: { enabled: true, options: ["Instagram"], allowOther: false } }),
    );
    expect(notAllowed).toEqual({ ok: false, errors: { heardFromOther: "Choisissez une des propositions." } });
  });

  it("ordre de focus : champs dans l'ordre de l'écran, complémentaires compris", () => {
    expect(fieldOrder(withExtras)).toEqual([
      "firstName",
      "lastName",
      "email",
      "phone",
      `extra:${TEXT_FIELD}`,
      `extra:${CHOICE_FIELD}`,
      "heardFrom",
      "heardFromOther",
    ]);
  });
});

describe("captureCopyOf", () => {
  it("libellés propres à chaque moment de la capture", () => {
    expect(captureCopyOf("before_result")).toMatchObject({
      heading: "Dernière étape avant votre profil",
      submitLabel: "Découvrir mon profil",
    });
    expect(captureCopyOf("after_result_required").submitLabel).toBe("Voir la suite");
    expect(captureCopyOf("after_result_optional").heading).toBe("Restons en contact");
  });
});
