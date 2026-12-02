import { describe, expect, it } from "vitest";

import { contactFiltersSchema } from "@/server/schemas/contact-filters";

import { describeSegmentFilters } from "./segment-summary";

const ID_1 = "11111111-1111-4111-8111-111111111111";
const ID_2 = "22222222-2222-4222-8222-222222222222";
const catalog = {
  stages: [{ id: ID_1, name: "Qualifié", color: "#000000", position: 0 }],
  tags: [{ id: ID_2, name: "Chaud", color: "#000000" }],
  sources: [],
};

describe("describeSegmentFilters", () => {
  it("décrit chaque critère en français", () => {
    const filters = contactFiltersSchema.parse({
      q: "marie",
      types: ["prospect", "student"],
      stageIds: [ID_1],
      tagIds: [ID_2],
      noTag: true,
      createdWithinDays: 30,
      createdTo: "2026-03-31",
    });
    expect(describeSegmentFilters(filters, catalog)).toEqual([
      "Recherche : « marie »",
      "Type : Prospect, Élève",
      "Étape : Qualifié",
      "Étiquette : Chaud, Sans étiquette",
      "Créé depuis moins de 30 jours",
      "Créé jusqu'au 31/03/2026",
    ]);
  });

  it("décrit les canaux, « Non attribué » compris", () => {
    const filters = contactFiltersSchema.parse({ channels: ["instagram", "none", "email"] });
    expect(describeSegmentFilters(filters, catalog)).toEqual(["Canal : Instagram, Non attribué, E-mail"]);
  });

  it("dates fixes et élément supprimé", () => {
    const filters = contactFiltersSchema.parse({ createdFrom: "2026-01-05", sourceIds: [ID_1] });
    expect(describeSegmentFilters(filters, catalog)).toEqual([
      "Origine : élément supprimé",
      "Créé depuis le 05/01/2026",
    ]);
  });

  it("décrit la facette « Consentement » (états, ordre stable, valeurs inconnues ignorées par le schéma)", () => {
    const filters = contactFiltersSchema.parse({ marketing: ["unsubscribed", "unknown"] });
    expect(describeSegmentFilters(filters, catalog)).toEqual(["Consentement : Désinscrit, Consentement inconnu"]);
    const seul = contactFiltersSchema.parse({ marketing: ["valid"], noTag: true });
    expect(describeSegmentFilters(seul, catalog)).toEqual([
      "Consentement : Consentement valide",
      "Étiquette : Sans étiquette",
    ]);
    // Aucun critère de consentement : aucune puce « Consentement »
    expect(describeSegmentFilters(contactFiltersSchema.parse({ noTag: true }), catalog).join("|")).not.toContain(
      "Consentement",
    );
  });
});
