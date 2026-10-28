import { describe, expect, it } from "vitest";

import { DEFAULT_CONTACT_LIST_QUERY } from "@/server/schemas/contact-filters";

import {
  clearFilters,
  contactsHref,
  describeContactTotal,
  filterButtonLabel,
  formatCount,
  pickFilters,
  toggleValue,
} from "./contact-list-helpers";

describe("describeContactTotal", () => {
  it("conserve les textes historiques sans filtre", () => {
    expect(describeContactTotal(51, 51, false)).toBe("51 contacts");
    expect(describeContactTotal(1, 1, false)).toBe("1 contact");
  });

  it("annonce résultats et total avec un filtre, avec les bons accords", () => {
    expect(describeContactTotal(12, 5012, true)).toBe(`12 résultats sur ${formatCount(5012)} contacts`);
    expect(describeContactTotal(1, 1, true)).toBe("1 résultat sur 1 contact");
    expect(describeContactTotal(0, 40, true)).toBe("0 résultat sur 40 contacts");
  });
});

describe("filterButtonLabel", () => {
  it("affiche le nombre choisi seulement s'il y en a", () => {
    expect(filterButtonLabel("Étape", 0)).toBe("Étape");
    expect(filterButtonLabel("Étape", 2)).toBe("Étape · 2");
  });
});

describe("toggleValue", () => {
  it("ajoute puis retire sans muter l'entrée", () => {
    const base = ["a"];
    expect(toggleValue(base, "b")).toEqual(["a", "b"]);
    expect(toggleValue(base, "a")).toEqual([]);
    expect(base).toEqual(["a"]);
  });
});

describe("contactsHref", () => {
  it("renvoie /contacts sans paramètre pour la requête par défaut", () => {
    expect(contactsHref(DEFAULT_CONTACT_LIST_QUERY)).toBe("/contacts");
  });

  it("conserve filtres, tri et page", () => {
    const href = contactsHref({
      ...DEFAULT_CONTACT_LIST_QUERY,
      q: "awa",
      noTag: true,
      sort: "name",
      dir: "asc",
      page: 3,
    });
    const params = new URL(href, "http://x").searchParams;
    expect(params.get("q")).toBe("awa");
    expect(params.getAll("tag")).toEqual(["none"]);
    expect(params.get("sort")).toBe("name");
    expect(params.get("dir")).toBe("asc");
    expect(params.get("page")).toBe("3");
  });
});

describe("clearFilters et pickFilters", () => {
  it("efface les filtres, garde le tri, revient à la page 1", () => {
    const query = {
      ...DEFAULT_CONTACT_LIST_QUERY,
      q: "x",
      types: ["client" as const],
      sort: "name" as const,
      dir: "asc" as const,
      page: 4,
    };
    expect(clearFilters(query)).toEqual({ ...DEFAULT_CONTACT_LIST_QUERY, sort: "name", dir: "asc" });
  });

  it("extrait les filtres sans tri ni page", () => {
    const filters = pickFilters({ ...DEFAULT_CONTACT_LIST_QUERY, q: "x", page: 2, sort: "name" });
    expect(filters).not.toHaveProperty("page");
    expect(filters).not.toHaveProperty("sort");
    expect(filters.q).toBe("x");
  });
});
