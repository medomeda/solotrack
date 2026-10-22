import { describe, expect, it } from "vitest";

import {
  contactPatchSchema,
  createContactSchema,
  emailSchema,
  leadScoreSchema,
  parsePageParam,
  updateContactNotesSchema,
  updateContactSchema,
} from "./contacts";

const STAGE_ID = "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b";
const CONTACT_ID = "7d9e1a2b-3c4d-4e5f-8a9b-0c1d2e3f4a5b";

function firstMessage(result: { success: false; error: { issues: { message: string }[] } }): string {
  return result.error.issues[0]?.message ?? "";
}

describe("emailSchema (C-03, C-04)", () => {
  it.each([
    ["chaîne vide", ""],
    ["espaces seuls", "   "],
    ["sans @", "jean.dupont.exemple.fr"],
    ["a@b (domaine sans point)", "a@b"],
    ["espace interne", "jean dupont@exemple.fr"],
    ["double @", "jean@@exemple.fr"],
    ["deux @ séparés", "jean@dupont@exemple.fr"],
  ])("refuse un e-mail invalide : %s", (_label, value) => {
    const result = emailSchema.safeParse(value);
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(firstMessage(result)).toMatch(/Adresse e-mail (invalide|obligatoire)/);
    }
  });

  it("refuse une valeur absente avec un message en français", () => {
    const result = emailSchema.safeParse(undefined);
    expect(result.success).toBe(false);
    if (!result.success) expect(firstMessage(result)).toBe("Adresse e-mail obligatoire");
  });

  it("refuse un e-mail de plus de 254 caractères", () => {
    const result = emailSchema.safeParse(`${"a".repeat(250)}@exemple.fr`);
    expect(result.success).toBe(false);
    if (!result.success) expect(firstMessage(result)).toBe("Adresse e-mail trop longue");
  });

  it("accepte un e-mail valide et le normalise : majuscules et espaces autour (C-04)", () => {
    const result = emailSchema.safeParse("  Jean.Dupont@Exemple.FR \t");
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toBe("jean.dupont@exemple.fr");
  });

  it("accepte un e-mail avec un sous-adressage", () => {
    expect(emailSchema.safeParse("jean+crm@exemple.fr").success).toBe(true);
  });
});

describe("createContactSchema", () => {
  it("applique les valeurs par défaut : champs vides à null, type prospect", () => {
    const result = createContactSchema.safeParse({ email: "a@exemple.fr", pipelineStageId: STAGE_ID });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toEqual({
        email: "a@exemple.fr",
        firstName: null,
        lastName: null,
        phone: null,
        type: "prospect",
        pipelineStageId: STAGE_ID,
      });
    }
  });

  it("convertit les chaînes vides ou blanches en null", () => {
    const result = createContactSchema.safeParse({
      email: "a@exemple.fr",
      firstName: "",
      lastName: "   ",
      phone: "",
      pipelineStageId: STAGE_ID,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.firstName).toBeNull();
      expect(result.data.lastName).toBeNull();
      expect(result.data.phone).toBeNull();
    }
  });

  it("rogne les champs texte", () => {
    const result = createContactSchema.safeParse({
      email: "a@exemple.fr",
      firstName: "  Jean ",
      lastName: " Dupont  ",
      phone: " 06 12 34 56 78 ",
      type: "client",
      pipelineStageId: STAGE_ID,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data).toMatchObject({
        firstName: "Jean",
        lastName: "Dupont",
        phone: "06 12 34 56 78",
        type: "client",
      });
    }
  });

  it("exige l'étape", () => {
    expect(createContactSchema.safeParse({ email: "a@exemple.fr" }).success).toBe(false);
  });

  it.each(["", "pas-un-uuid", "12345"])("refuse une étape qui n'est pas un UUID : %j", (pipelineStageId) => {
    expect(createContactSchema.safeParse({ email: "a@exemple.fr", pipelineStageId }).success).toBe(false);
  });

  it("refuse un type inconnu", () => {
    const result = createContactSchema.safeParse({
      email: "a@exemple.fr",
      type: "partenaire",
      pipelineStageId: STAGE_ID,
    });
    expect(result.success).toBe(false);
    if (!result.success) expect(firstMessage(result)).toBe("Type de contact invalide");
  });

  it("accepte les trois types", () => {
    for (const type of ["prospect", "client", "student"]) {
      const result = createContactSchema.safeParse({ email: "a@exemple.fr", type, pipelineStageId: STAGE_ID });
      expect(result.success, type).toBe(true);
    }
  });

  it("refuse un e-mail invalide", () => {
    expect(createContactSchema.safeParse({ email: "a@b", pipelineStageId: STAGE_ID }).success).toBe(false);
  });

  it("refuse des longueurs maximales dépassées (prénom, nom, téléphone)", () => {
    const base = { email: "a@exemple.fr", pipelineStageId: STAGE_ID };
    const tooLongFirst = createContactSchema.safeParse({ ...base, firstName: "x".repeat(101) });
    const tooLongLast = createContactSchema.safeParse({ ...base, lastName: "x".repeat(101) });
    const tooLongPhone = createContactSchema.safeParse({ ...base, phone: "1".repeat(41) });
    expect(tooLongFirst.success).toBe(false);
    expect(tooLongLast.success).toBe(false);
    expect(tooLongPhone.success).toBe(false);
    if (!tooLongFirst.success) expect(firstMessage(tooLongFirst)).toBe("Prénom trop long");
    if (!tooLongLast.success) expect(firstMessage(tooLongLast)).toBe("Nom trop long");
    if (!tooLongPhone.success) expect(firstMessage(tooLongPhone)).toBe("Numéro de téléphone trop long");
  });

  it("accepte exactement les longueurs maximales", () => {
    const result = createContactSchema.safeParse({
      email: "a@exemple.fr",
      firstName: "x".repeat(100),
      lastName: "y".repeat(100),
      phone: "1".repeat(40),
      pipelineStageId: STAGE_ID,
    });
    expect(result.success).toBe(true);
  });

  it("conserve tels quels les balises HTML et caractères spéciaux (C-24)", () => {
    const hostile = `<script>alert("x")</script> & 'Robert'); --`;
    const result = createContactSchema.safeParse({
      email: "a@exemple.fr",
      firstName: hostile,
      lastName: "<b>Dupont</b>",
      pipelineStageId: STAGE_ID,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.firstName).toBe(hostile);
      expect(result.data.lastName).toBe("<b>Dupont</b>");
    }
  });

  it("conserve à l'identique accents et caractères non latins (C-25)", () => {
    const values = ["Éloïse-Zoë Ñandú", "Çağla Öztürk", "山田太郎", "Мария Иванова", "محمد", "O'Brien 🙂"];
    for (const name of values) {
      const result = createContactSchema.safeParse({
        email: "a@exemple.fr",
        firstName: name,
        pipelineStageId: STAGE_ID,
      });
      expect(result.success, name).toBe(true);
      if (result.success) expect(result.data.firstName).toBe(name);
    }
  });
});

describe("contactPatchSchema et updateContactSchema (mise à jour partielle stricte)", () => {
  it("accepte un patch partiel et ne renvoie que les champs fournis", () => {
    const result = contactPatchSchema.safeParse({ firstName: " Jean " });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual({ firstName: "Jean" });
  });

  it("transforme une chaîne vide en null (champ effacé)", () => {
    const result = contactPatchSchema.safeParse({ firstName: "", lastName: "  ", phone: "" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data).toEqual({ firstName: null, lastName: null, phone: null });
  });

  it("refuse un e-mail effacé ou invalide", () => {
    expect(contactPatchSchema.safeParse({ email: "" }).success).toBe(false);
    expect(contactPatchSchema.safeParse({ email: "a@b" }).success).toBe(false);
  });

  it("normalise l'e-mail du patch", () => {
    const result = contactPatchSchema.safeParse({ email: " NOUVEAU@Exemple.fr " });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.email).toBe("nouveau@exemple.fr");
  });

  it.each([
    ["sourceId (origine, C-15)", { sourceId: CONTACT_ID }],
    ["workspaceId", { workspaceId: CONTACT_ID }],
    ["pipelineStageId (passe par changeContactStage)", { pipelineStageId: STAGE_ID }],
    ["champ inconnu", { champInconnu: "x" }],
    ["champ inconnu mêlé à un champ valide", { firstName: "Jean", sourceId: CONTACT_ID }],
  ])("refuse un champ non modifiable : %s", (_label, patch) => {
    expect(contactPatchSchema.safeParse(patch).success).toBe(false);
    expect(updateContactSchema.safeParse({ id: CONTACT_ID, patch }).success).toBe(false);
  });

  it("refuse un patch vide avec le message « Aucune modification »", () => {
    const result = updateContactSchema.safeParse({ id: CONTACT_ID, patch: {} });
    expect(result.success).toBe(false);
    if (!result.success) expect(firstMessage(result)).toBe("Aucune modification");
  });

  it("refuse un identifiant qui n'est pas un UUID", () => {
    expect(updateContactSchema.safeParse({ id: "1", patch: { firstName: "Jean" } }).success).toBe(false);
  });

  it("accepte un patch valide complet", () => {
    const result = updateContactSchema.safeParse({
      id: CONTACT_ID,
      patch: { email: "A@B.fr", firstName: "Jean", lastName: "", phone: "06", type: "student", leadScore: 12 },
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.patch).toEqual({
        email: "a@b.fr",
        firstName: "Jean",
        lastName: null,
        phone: "06",
        type: "student",
        leadScore: 12,
      });
    }
  });
});

describe("leadScoreSchema", () => {
  it.each([0, 1, 50, 1_000_000])("accepte l'entier %d", (value) => {
    expect(leadScoreSchema.safeParse(value).success).toBe(true);
  });

  it("refuse un négatif", () => {
    const result = leadScoreSchema.safeParse(-1);
    expect(result.success).toBe(false);
    if (!result.success) expect(firstMessage(result)).toBe("Le score ne peut pas être négatif");
  });

  it("refuse un décimal", () => {
    const result = leadScoreSchema.safeParse(1.5);
    expect(result.success).toBe(false);
    if (!result.success) expect(firstMessage(result)).toBe("Le score doit être un nombre entier");
  });

  it.each(["12", "abc", "", null, undefined, Number.NaN, Number.POSITIVE_INFINITY])(
    "refuse une valeur non numérique ou non finie : %j",
    (value) => {
      expect(leadScoreSchema.safeParse(value).success).toBe(false);
    },
  );

  it("renvoie un message en français pour un texte", () => {
    const result = leadScoreSchema.safeParse("abc");
    expect(result.success).toBe(false);
    if (!result.success) expect(firstMessage(result)).toBe("Le score doit être un nombre");
  });

  it("refuse un score supérieur au maximum", () => {
    const result = leadScoreSchema.safeParse(1_000_001);
    expect(result.success).toBe(false);
    if (!result.success) expect(firstMessage(result)).toBe("Score trop élevé");
  });
});

describe("updateContactNotesSchema", () => {
  it("conserve les notes telles quelles (espaces et retours à la ligne inclus)", () => {
    const notes = "  Ligne 1\n\n  Ligne 2 <i>é</i> 山田  ";
    const result = updateContactNotesSchema.safeParse({ id: CONTACT_ID, notes });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.notes).toBe(notes);
  });

  it.each(["", "   ", "\n\t \n"])("transforme une chaîne blanche en null : %j", (notes) => {
    const result = updateContactNotesSchema.safeParse({ id: CONTACT_ID, notes });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.notes).toBeNull();
  });

  it("accepte 10 000 caractères et refuse 10 001", () => {
    expect(updateContactNotesSchema.safeParse({ id: CONTACT_ID, notes: "n".repeat(10_000) }).success).toBe(true);
    const result = updateContactNotesSchema.safeParse({ id: CONTACT_ID, notes: "n".repeat(10_001) });
    expect(result.success).toBe(false);
    if (!result.success) expect(firstMessage(result)).toBe("Notes trop longues");
  });

  it("refuse des notes non textuelles", () => {
    expect(updateContactNotesSchema.safeParse({ id: CONTACT_ID, notes: null }).success).toBe(false);
    expect(updateContactNotesSchema.safeParse({ id: CONTACT_ID, notes: 12 }).success).toBe(false);
  });
});

describe("parsePageParam", () => {
  it.each([
    ["3", 3],
    ["1", 1],
    ["100000", 100_000],
  ])("accepte la page %j", (value, expected) => {
    expect(parsePageParam(value)).toBe(expected);
  });

  it.each([
    ["absent", undefined],
    ["chaîne vide", ""],
    ["zéro", "0"],
    ["négatif", "-2"],
    ["décimal", "2.5"],
    ["texte", "abc"],
    ["infini", "Infinity"],
    ["trop grand", "100001"],
    ["tableau vide", []],
    ["tableau dont le premier élément est invalide", ["abc", "3"]],
  ])("retombe sur la page 1 : %s", (_label, value) => {
    expect(parsePageParam(value)).toBe(1);
  });

  it("utilise le premier élément d'un tableau", () => {
    expect(parsePageParam(["4", "7"])).toBe(4);
  });
});
