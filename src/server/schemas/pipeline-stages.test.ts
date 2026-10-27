import { describe, expect, it } from "vitest";

import {
  createPipelineStageSchema,
  reorderPipelineStagesSchema,
  stageColorSchema,
  stageNameSchema,
  updatePipelineStageSchema,
} from "./pipeline-stages";

const STAGE_ID = "3f2b8c1e-5a4d-4e6f-9b7a-1c2d3e4f5a6b";
const STAGE_ID_2 = "7d9e1a2b-3c4d-4e5f-8a9b-0c1d2e3f4a5b";

function firstMessage(result: { success: false; error: { issues: { message: string }[] } }): string {
  return result.error.issues[0]?.message ?? "";
}

describe("stageNameSchema", () => {
  it("rogne le nom", () => {
    const parsed = stageNameSchema.safeParse("  Rendez-vous pris  ");
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toBe("Rendez-vous pris");
  });

  it.each([
    ["chaîne vide", ""],
    ["espaces seuls", "   "],
    ["non renseigné", undefined],
  ])("refuse un nom vide : %s", (_label, value) => {
    const parsed = stageNameSchema.safeParse(value);
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(firstMessage(parsed)).toBe("Le nom de l'étape est obligatoire");
  });

  it("refuse un nom de plus de 60 caractères", () => {
    const parsed = stageNameSchema.safeParse("a".repeat(61));
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(firstMessage(parsed)).toBe("Nom d'étape trop long");
  });
});

describe("stageColorSchema", () => {
  it.each(["#aabbcc", "#AABBCC", "  #00FF7F  "])("accepte une couleur hexadécimale : %s", (value) => {
    const parsed = stageColorSchema.safeParse(value);
    expect(parsed.success).toBe(true);
    if (parsed.success) expect(parsed.data).toMatch(/^#[0-9a-f]{6}$/);
  });

  it.each(["#abc", "rouge", "#12345g", "rgb(0,0,0)", ""])("refuse une couleur invalide : %s", (value) => {
    const parsed = stageColorSchema.safeParse(value);
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(firstMessage(parsed)).toBe("Couleur invalide");
  });
});

describe("createPipelineStageSchema", () => {
  it("applique la couleur par défaut", () => {
    const parsed = createPipelineStageSchema.safeParse({ name: "Nouvelle étape" });
    expect(parsed.success).toBe(true);
    if (parsed.success) {
      expect(parsed.data.name).toBe("Nouvelle étape");
      expect(parsed.data.color).toBe("#888888");
    }
  });

  it("refuse un champ inconnu", () => {
    expect(createPipelineStageSchema.safeParse({ name: "X", workspaceId: STAGE_ID }).success).toBe(false);
  });
});

describe("updatePipelineStageSchema", () => {
  it("accepte un renommage seul", () => {
    expect(updatePipelineStageSchema.safeParse({ id: STAGE_ID, name: "Contacté" }).success).toBe(true);
  });

  it("accepte un changement de couleur seul", () => {
    expect(updatePipelineStageSchema.safeParse({ id: STAGE_ID, color: "#112233" }).success).toBe(true);
  });

  it("refuse un identifiant invalide", () => {
    expect(updatePipelineStageSchema.safeParse({ id: "abc", name: "X" }).success).toBe(false);
  });

  it("refuse une modification vide", () => {
    const parsed = updatePipelineStageSchema.safeParse({ id: STAGE_ID });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(firstMessage(parsed)).toBe("Aucune modification");
  });
});

describe("reorderPipelineStagesSchema", () => {
  it("accepte une liste d'identifiants uniques", () => {
    expect(reorderPipelineStagesSchema.safeParse({ orderedIds: [STAGE_ID, STAGE_ID_2] }).success).toBe(true);
  });

  it("refuse une liste vide", () => {
    const parsed = reorderPipelineStagesSchema.safeParse({ orderedIds: [] });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(firstMessage(parsed)).toBe("Aucune étape à réordonner");
  });

  it("refuse les doublons", () => {
    const parsed = reorderPipelineStagesSchema.safeParse({ orderedIds: [STAGE_ID, STAGE_ID] });
    expect(parsed.success).toBe(false);
    if (!parsed.success) expect(firstMessage(parsed)).toBe("Identifiants en double");
  });

  it("refuse un identifiant non UUID", () => {
    expect(reorderPipelineStagesSchema.safeParse({ orderedIds: ["1", "2"] }).success).toBe(false);
  });
});
