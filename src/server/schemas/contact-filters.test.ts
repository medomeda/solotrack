import { describe, expect, it } from "vitest";

import {
  CONTACT_FACET_MAX_VALUES,
  CONTACT_SEARCH_MAX_LENGTH,
  type ContactListQuery,
  contactFiltersSchema,
  DEFAULT_CONTACT_LIST_QUERY,
  hasActiveContactFilters,
  parseContactListQuery,
  serializeContactListQuery,
} from "./contact-filters";

const ID_1 = "11111111-1111-4111-8111-111111111111";
const ID_2 = "22222222-2222-4222-8222-222222222222";

describe("parseContactListQuery", () => {
  it("sans paramètre : valeurs par défaut (création décroissante, page 1)", () => {
    expect(parseContactListQuery(new URLSearchParams())).toEqual(DEFAULT_CONTACT_LIST_QUERY);
    expect(DEFAULT_CONTACT_LIST_QUERY).toMatchObject({ sort: "created", dir: "desc", page: 1, q: "" });
  });

  it("lit tous les paramètres, y compris les facettes répétées", () => {
    const params = new URLSearchParams(
      `q=marie dupont&type=client&type=prospect&stage=${ID_1}&source=${ID_2}&channel=whatsapp&channel=none&tag=${ID_1}&tag=${ID_2}` +
        "&from=2026-01-05&to=2026-02-10&sort=name&dir=asc&page=3",
    );
    expect(parseContactListQuery(params)).toEqual({
      q: "marie dupont",
      types: ["client", "prospect"],
      stageIds: [ID_1],
      sourceIds: [ID_2],
      channels: ["whatsapp", "none"],
      marketing: [],
      tagIds: [ID_1, ID_2],
      noTag: false,
      createdFrom: "2026-01-05",
      createdWithinDays: null,
      createdTo: "2026-02-10",
      sort: "name",
      dir: "asc",
      page: 3,
    });
  });

  it("accepte l'objet searchParams de Next.js (valeur simple ou tableau)", () => {
    const parsed = parseContactListQuery({ type: ["client", "student"], q: "x", page: "2", stage: undefined });
    expect(parsed).toMatchObject({ types: ["client", "student"], q: "x", page: 2, stageIds: [] });
  });

  it("ignore les valeurs invalides sans lever d'exception", () => {
    const parsed = parseContactListQuery(
      new URLSearchParams(
        `type=inconnu&type=client&stage=pas-un-uuid&stage=${ID_1}&source=1&tag=oups&from=2026-02-30&to=hier` +
          "&sort=email&dir=up&page=abc",
      ),
    );
    expect(parsed).toEqual({
      ...DEFAULT_CONTACT_LIST_QUERY,
      types: ["client"],
      stageIds: [ID_1],
    });
  });

  it("page : entier >= 1 uniquement", () => {
    for (const value of ["0", "-2", "1.5", "", "NaN", "9999999999"]) {
      expect(parseContactListQuery(new URLSearchParams({ page: value })).page).toBe(1);
    }
    expect(parseContactListQuery(new URLSearchParams({ page: "12" })).page).toBe(12);
  });

  it("dédoublonne les valeurs et borne le nombre de valeurs par facette", () => {
    const many = Array.from({ length: 80 }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    const params = new URLSearchParams();
    for (const id of many) params.append("stage", id);
    params.append("stage", many[0] ?? "");
    expect(parseContactListQuery(params).stageIds).toHaveLength(CONTACT_FACET_MAX_VALUES);
    expect(parseContactListQuery(new URLSearchParams(`type=client&type=client`)).types).toEqual(["client"]);
  });

  it("recherche : caractères de contrôle retirés, rognée, tronquée à 100 caractères", () => {
    expect(parseContactListQuery(new URLSearchParams({ q: "  a\u0000b\t " })).q).toBe("a b");
    const long = parseContactListQuery(new URLSearchParams({ q: "x".repeat(300) })).q;
    expect(long).toHaveLength(CONTACT_SEARCH_MAX_LENGTH);
  });

  it("conserve tels quels % _ \\ dans la recherche (l'échappement se fait au service)", () => {
    expect(parseContactListQuery(new URLSearchParams({ q: "100%_\\" })).q).toBe("100%_\\");
  });

  it("tag=none active « sans étiquette », seul ou avec des étiquettes", () => {
    expect(parseContactListQuery(new URLSearchParams("tag=none"))).toMatchObject({ noTag: true, tagIds: [] });
    expect(parseContactListQuery(new URLSearchParams(`tag=none&tag=${ID_1}`))).toMatchObject({
      noTag: true,
      tagIds: [ID_1],
    });
  });
});

describe("serializeContactListQuery", () => {
  it("requête par défaut : aucune valeur dans l'adresse", () => {
    expect(serializeContactListQuery(DEFAULT_CONTACT_LIST_QUERY).toString()).toBe("");
  });

  it("n'écrit que ce qui diffère des défauts, avec des noms courts", () => {
    const query: ContactListQuery = {
      ...DEFAULT_CONTACT_LIST_QUERY,
      q: "é&=",
      types: ["client"],
      tagIds: [ID_1],
      noTag: true,
      createdFrom: "2026-01-01",
      sort: "name",
      dir: "asc",
      page: 2,
    };
    const params = serializeContactListQuery(query);
    expect(params.get("q")).toBe("é&=");
    expect(params.getAll("tag")).toEqual([ID_1, "none"]);
    expect(params.get("sort")).toBe("name");
    expect(params.get("dir")).toBe("asc");
    expect(params.get("page")).toBe("2");
    expect(params.has("to")).toBe(false);
  });

  it("aller-retour : parse(serialize(q)) === q", () => {
    const query: ContactListQuery = {
      q: "marie 100%",
      types: ["prospect", "student"],
      stageIds: [ID_1, ID_2],
      sourceIds: [ID_2],
      tagIds: [ID_1],
      noTag: true,
      channels: ["facebook", "none"],
      marketing: ["valid", "unsubscribed"],
      createdFrom: "2026-03-01",
      createdWithinDays: null,
      createdTo: "2026-03-31",
      sort: "name",
      dir: "asc",
      page: 4,
    };
    expect(parseContactListQuery(serializeContactListQuery(query))).toEqual(query);
    const sortedDesc = { ...DEFAULT_CONTACT_LIST_QUERY, sort: "name" as const };
    expect(parseContactListQuery(serializeContactListQuery(sortedDesc))).toEqual(sortedDesc);
  });
});

describe("contactFiltersSchema", () => {
  it("applique les défauts et refuse recherche trop longue, UUID ou date invalides", () => {
    expect(contactFiltersSchema.parse({})).toMatchObject({ q: "", types: [], noTag: false, createdFrom: null });
    expect(contactFiltersSchema.safeParse({ q: "x".repeat(101) }).success).toBe(false);
    expect(contactFiltersSchema.safeParse({ stageIds: ["x"] }).success).toBe(false);
    expect(contactFiltersSchema.safeParse({ createdFrom: "2026-13-01" }).success).toBe(false);
    expect(contactFiltersSchema.safeParse({ types: ["autre"] }).success).toBe(false);
    expect(contactFiltersSchema.safeParse({ q: "a\0b" }).success).toBe(false);
  });

  it("hasActiveContactFilters ignore tri et page", () => {
    expect(hasActiveContactFilters(DEFAULT_CONTACT_LIST_QUERY)).toBe(false);
    const sorted: ContactListQuery = { ...DEFAULT_CONTACT_LIST_QUERY, sort: "name", page: 3 };
    expect(hasActiveContactFilters(sorted)).toBe(false);
    expect(hasActiveContactFilters({ ...DEFAULT_CONTACT_LIST_QUERY, noTag: true })).toBe(true);
    expect(hasActiveContactFilters({ ...DEFAULT_CONTACT_LIST_QUERY, q: "a" })).toBe(true);
  });
});

describe("durée glissante createdWithinDays", () => {
  it("accepte un entier de 1 à 3650, refuse le reste", () => {
    expect(contactFiltersSchema.parse({}).createdWithinDays).toBeNull();
    expect(contactFiltersSchema.safeParse({ createdWithinDays: 30 }).success).toBe(true);
    expect(contactFiltersSchema.safeParse({ createdWithinDays: 3650 }).success).toBe(true);
    for (const bad of [0, -1, 3651, 1.5, "30"]) {
      expect(contactFiltersSchema.safeParse({ createdWithinDays: bad }).success).toBe(false);
    }
  });

  it("URL : paramètre within, valeurs invalides ignorées, `from` l'emporte", () => {
    expect(parseContactListQuery(new URLSearchParams("within=30")).createdWithinDays).toBe(30);
    for (const bad of ["0", "3651", "abc", "1.5", "-2", ""]) {
      expect(parseContactListQuery(new URLSearchParams({ within: bad })).createdWithinDays).toBeNull();
    }
    const both = parseContactListQuery(new URLSearchParams("from=2026-01-01&within=30"));
    expect(both.createdFrom).toBe("2026-01-01");
    expect(both.createdWithinDays).toBeNull();
  });

  it("aller-retour, hasActiveContactFilters et sérialisation exclusive", () => {
    const query: ContactListQuery = { ...DEFAULT_CONTACT_LIST_QUERY, createdWithinDays: 90 };
    expect(serializeContactListQuery(query).get("within")).toBe("90");
    expect(parseContactListQuery(serializeContactListQuery(query))).toEqual(query);
    expect(hasActiveContactFilters(query)).toBe(true);
    const both: ContactListQuery = { ...query, createdFrom: "2026-01-01" };
    expect(serializeContactListQuery(both).has("within")).toBe(false);
  });
});
