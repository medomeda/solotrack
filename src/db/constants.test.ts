import { describe, expect, it } from "vitest";

import {
  CONTACT_TYPES,
  INTERACTION_TYPES,
  INTERACTION_TYPES_PHASE_1,
  INTERACTION_TYPES_RESERVED,
  SOURCE_TYPES,
  WORKSPACE_ROLES,
} from "./constants";

const lists = {
  CONTACT_TYPES,
  SOURCE_TYPES,
  INTERACTION_TYPES,
  INTERACTION_TYPES_PHASE_1,
  INTERACTION_TYPES_RESERVED,
  WORKSPACE_ROLES,
};

describe("constantes de valeurs", () => {
  for (const [name, values] of Object.entries(lists)) {
    it(`${name} ne contient aucun doublon`, () => {
      expect(new Set(values).size).toBe(values.length);
    });
  }

  it("les types de la Phase 1 sont inclus dans les types d'interaction", () => {
    for (const type of INTERACTION_TYPES_PHASE_1) {
      expect(INTERACTION_TYPES).toContain(type);
    }
  });

  it("les types réservés sont aussi inclus et ne chevauchent pas ceux de la Phase 1", () => {
    for (const type of INTERACTION_TYPES_RESERVED) {
      expect(INTERACTION_TYPES).toContain(type);
      expect(INTERACTION_TYPES_PHASE_1).not.toContain(type as never);
    }
  });
});
