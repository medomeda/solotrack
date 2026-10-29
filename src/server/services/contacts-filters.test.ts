// Filtres, recherche, tri et pagination de la liste des contacts (épic 1.4).
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, contactTags, sources } from "@/db/schema";
import { db } from "@/lib/db";
import { type ContactListQuery, DEFAULT_CONTACT_LIST_QUERY } from "@/server/schemas/contact-filters";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

import { ACCENT_FROM, ACCENT_TO, escapeLikePattern, foldSearchText, searchWords } from "./contact-filters";
import { listContacts } from "./contacts";

let ws: TestWorkspace;

beforeEach(async () => {
  ws = await createTestWorkspace("filters");
});
afterEach(cleanup);

const query = (overrides: Partial<ContactListQuery>): ContactListQuery => ({
  ...DEFAULT_CONTACT_LIST_QUERY,
  ...overrides,
});

async function emails(overrides: Partial<ContactListQuery>): Promise<string[]> {
  return (await listContacts(ws.ctx(), query(overrides))).items.map((item) => item.email);
}

async function addContact(
  email: string,
  opts: {
    first?: string;
    last?: string;
    type?: "prospect" | "client" | "student";
    stage?: number;
    sourceId?: string;
    createdAt?: Date;
  } = {},
): Promise<string> {
  const { id } = await insertTestContact(ws, {
    email,
    stageId: ws.stageIds[opts.stage ?? 0],
    createdAt: opts.createdAt,
    values: {
      firstName: opts.first ?? null,
      lastName: opts.last ?? null,
      type: opts.type ?? "prospect",
      sourceId: opts.sourceId ?? null,
    },
  });
  return id;
}

async function tag(contactId: string, tagIndex: number): Promise<void> {
  await db.insert(contactTags).values({ workspaceId: ws.workspaceId, contactId, tagId: ws.tagIds[tagIndex] ?? "" });
}

describe("utilitaires de recherche", () => {
  it("la table d'accents est cohérente et plie majuscules et accents", () => {
    expect([...ACCENT_FROM]).toHaveLength([...ACCENT_TO].length);
    expect(foldSearchText("HÉLÈNE Çà Ñandú")).toBe("helene ca nandu");
  });

  it("échappe % _ \\ pour un motif LIKE", () => {
    expect(escapeLikePattern("100%_\\x")).toBe("100\\%\\_\\\\x");
  });

  it("découpe en mots (10 au maximum)", () => {
    expect(searchWords("  Marie   DUPONT ")).toEqual(["marie", "dupont"]);
    expect(searchWords("a b c d e f g h i j k l")).toHaveLength(10);
    expect(searchWords("   ")).toEqual([]);
  });
});

describe("recherche texte", () => {
  beforeEach(async () => {
    await addContact("marie.dupont@test.invalid", { first: "Marie", last: "Dupont" });
    await addContact("helene@test.invalid", { first: "Hélène", last: "Martin" });
    await addContact("paul@test.invalid", { first: "Paul", last: "Durand" });
    await addContact("p%_q@test.invalid", { first: "Cent%", last: "Sous_tiret" });
  });

  it("insensible à la casse", async () => {
    expect(await emails({ q: "MARIE" })).toEqual(["marie.dupont@test.invalid"]);
  });

  it("insensible aux accents, dans les deux sens", async () => {
    expect(await emails({ q: "helene" })).toEqual(["helene@test.invalid"]);
    expect(await emails({ q: "HÉLÈNE" })).toEqual(["helene@test.invalid"]);
    await addContact("zoe@test.invalid", { first: "Zoe", last: "Dubois" });
    await addContact("zoe2@test.invalid", { first: "Zoé", last: "Dubois" });
    expect((await emails({ q: "zoé" })).sort()).toEqual(["zoe2@test.invalid", "zoe@test.invalid"]);
  });

  it("cherche dans le prénom, le nom et l'e-mail (sous-chaîne)", async () => {
    expect(await emails({ q: "durand" })).toEqual(["paul@test.invalid"]);
    expect(await emails({ q: "aul@te" })).toEqual(["paul@test.invalid"]);
  });

  it("chaque mot doit se retrouver dans au moins un champ (champs différents permis)", async () => {
    expect(await emails({ q: "dupont marie" })).toEqual(["marie.dupont@test.invalid"]);
    expect(await emails({ q: "marie martin" })).toEqual([]);
    expect(await emails({ q: "hélène martin" })).toEqual(["helene@test.invalid"]);
  });

  it("les caractères % _ \\ sont littéraux", async () => {
    expect(await emails({ q: "%" })).toEqual(["p%_q@test.invalid"]);
    expect(await emails({ q: "_" })).toEqual(["p%_q@test.invalid"]);
    expect(await emails({ q: "\\" })).toEqual([]);
    // « _ » ne joue pas le rôle de joker : « d_p » ne trouve pas « dup »
    expect(await emails({ q: "d_p" })).toEqual([]);
  });

  it("recherche vide : aucun filtre", async () => {
    expect((await listContacts(ws.ctx(), query({ q: "   " }))).total).toBe(4);
  });
});

describe("facettes", () => {
  let sourceB: string;
  let ids: { a: string; b: string; c: string; d: string };

  beforeEach(async () => {
    const [created] = await db
      .insert(sources)
      .values({ workspaceId: ws.workspaceId, name: "Webinaire", type: "webinar" })
      .returning({ id: sources.id });
    sourceB = created?.id ?? "";
    ids = {
      a: await addContact("a@test.invalid", { type: "prospect", stage: 0, sourceId: ws.sourceId }),
      b: await addContact("b@test.invalid", { type: "client", stage: 1, sourceId: sourceB }),
      c: await addContact("c@test.invalid", { type: "student", stage: 2, sourceId: sourceB }),
      d: await addContact("d@test.invalid", { type: "client", stage: 1 }),
    };
    await tag(ids.a, 0);
    await tag(ids.b, 0);
    await tag(ids.b, 1);
    await tag(ids.c, 2);
  });

  const sorted = async (overrides: Partial<ContactListQuery>) => (await emails(overrides)).sort();

  it("type : OU dans la facette", async () => {
    expect(await sorted({ types: ["client"] })).toEqual(["b@test.invalid", "d@test.invalid"]);
    expect(await sorted({ types: ["client", "student"] })).toEqual([
      "b@test.invalid",
      "c@test.invalid",
      "d@test.invalid",
    ]);
  });

  it("étape : OU dans la facette", async () => {
    expect(await sorted({ stageIds: [ws.stageIds[1] ?? ""] })).toEqual(["b@test.invalid", "d@test.invalid"]);
    expect(await sorted({ stageIds: [ws.stageIds[0] ?? "", ws.stageIds[2] ?? ""] })).toEqual([
      "a@test.invalid",
      "c@test.invalid",
    ]);
  });

  it("origine : OU dans la facette", async () => {
    expect(await sorted({ sourceIds: [sourceB] })).toEqual(["b@test.invalid", "c@test.invalid"]);
    expect(await sorted({ sourceIds: [sourceB, ws.sourceId] })).toEqual([
      "a@test.invalid",
      "b@test.invalid",
      "c@test.invalid",
    ]);
  });

  it("étiquette : au moins une, sans doublon de ligne", async () => {
    // b porte les deux étiquettes : il n'apparaît qu'une fois et le total est exact
    const page = await listContacts(ws.ctx(), query({ tagIds: [ws.tagIds[0] ?? "", ws.tagIds[1] ?? ""] }));
    expect(page.total).toBe(2);
    expect(page.items.map((i) => i.email).sort()).toEqual(["a@test.invalid", "b@test.invalid"]);
    // la liste montre toutes les étiquettes du contact, pas seulement celles du filtre
    expect(page.items.find((i) => i.email === "b@test.invalid")?.tags).toHaveLength(2);
  });

  it("« sans étiquette » seul, ou combiné (OU) à des étiquettes", async () => {
    expect(await sorted({ noTag: true })).toEqual(["d@test.invalid"]);
    expect(await sorted({ noTag: true, tagIds: [ws.tagIds[2] ?? ""] })).toEqual(["c@test.invalid", "d@test.invalid"]);
  });

  it("ET entre facettes", async () => {
    expect(await sorted({ types: ["client"], tagIds: [ws.tagIds[0] ?? ""] })).toEqual(["b@test.invalid"]);
    expect(await sorted({ types: ["client"], stageIds: [ws.stageIds[1] ?? ""], sourceIds: [sourceB] })).toEqual([
      "b@test.invalid",
    ]);
    expect(await sorted({ types: ["prospect"], stageIds: [ws.stageIds[1] ?? ""] })).toEqual([]);
    expect(await sorted({ q: "c@", types: ["student"], noTag: true })).toEqual([]);
  });

  it("un identifiant inconnu ne renvoie rien", async () => {
    const unknown = "00000000-0000-4000-8000-000000000000";
    expect(await emails({ stageIds: [unknown] })).toEqual([]);
    expect(await emails({ sourceIds: [unknown] })).toEqual([]);
    expect(await emails({ tagIds: [unknown] })).toEqual([]);
  });
});

describe("filtre par date de création (fuseau Europe/Paris, bornes incluses)", () => {
  beforeEach(async () => {
    // 31/01 23:30 à Paris = 22:30 UTC ; 01/02 00:00 Paris = 31/01 23:00 UTC ; 28/02 23:59 Paris ; 01/03 00:00 Paris
    await addContact("jan@test.invalid", { createdAt: new Date("2026-01-31T22:30:00Z") });
    await addContact("feb-start@test.invalid", { createdAt: new Date("2026-01-31T23:00:00Z") });
    await addContact("feb-end@test.invalid", { createdAt: new Date("2026-02-28T22:59:00Z") });
    await addContact("mar@test.invalid", { createdAt: new Date("2026-02-28T23:00:00Z") });
  });

  it("depuis / jusqu'au inclus", async () => {
    const result = await emails({ createdFrom: "2026-02-01", createdTo: "2026-02-28" });
    expect(result.sort()).toEqual(["feb-end@test.invalid", "feb-start@test.invalid"]);
  });

  it("depuis seul, jusqu'au seul", async () => {
    expect((await emails({ createdFrom: "2026-03-01" })).sort()).toEqual(["mar@test.invalid"]);
    expect((await emails({ createdTo: "2026-01-31" })).sort()).toEqual(["jan@test.invalid"]);
  });

  it("une seule journée", async () => {
    expect(await emails({ createdFrom: "2026-02-01", createdTo: "2026-02-01" })).toEqual(["feb-start@test.invalid"]);
  });
});

describe("filtre glissant « créé depuis moins de N jours »", () => {
  const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);

  beforeEach(async () => {
    await addContact("today@test.invalid", { createdAt: daysAgo(0) });
    await addContact("d5@test.invalid", { createdAt: daysAgo(5) });
    await addContact("d29@test.invalid", { createdAt: daysAgo(29) });
    await addContact("d40@test.invalid", { createdAt: daysAgo(40) });
  });

  it("ne garde que les contacts créés dans la fenêtre", async () => {
    expect((await emails({ createdWithinDays: 30 })).sort()).toEqual([
      "d29@test.invalid",
      "d5@test.invalid",
      "today@test.invalid",
    ]);
    expect((await emails({ createdWithinDays: 7 })).sort()).toEqual(["d5@test.invalid", "today@test.invalid"]);
    expect((await emails({ createdWithinDays: 3650 })).sort()).toHaveLength(4);
  });

  it("se combine avec « jusqu'au »", async () => {
    const yesterday = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(daysAgo(1));
    expect((await emails({ createdWithinDays: 30, createdTo: yesterday })).sort()).toEqual([
      "d29@test.invalid",
      "d5@test.invalid",
    ]);
  });

  it("`createdFrom` l'emporte si les deux sont fournis", async () => {
    const result = await emails({ createdWithinDays: 7, createdFrom: "2000-01-01" });
    expect(result).toHaveLength(4);
  });
});

describe("tri et pagination", () => {
  it("tri par nom croissant : nom, prénom, valeurs nulles en dernier", async () => {
    await addContact("1@test.invalid", { first: "Zoé", last: "Martin" });
    await addContact("2@test.invalid", { first: "Alice", last: "Martin" });
    await addContact("3@test.invalid", { first: "Bob", last: "Aubert" });
    await addContact("4@test.invalid", { first: "Sans", last: undefined });
    await addContact("5@test.invalid");
    const asc = await emails({ sort: "name", dir: "asc" });
    expect(asc.slice(0, 3)).toEqual(["3@test.invalid", "2@test.invalid", "1@test.invalid"]);
    expect(asc.slice(3)).toHaveLength(2);

    const desc = await emails({ sort: "name", dir: "desc" });
    expect(desc.slice(0, 3)).toEqual(["1@test.invalid", "2@test.invalid", "3@test.invalid"]);
    expect(desc.slice(3).sort()).toEqual(["4@test.invalid", "5@test.invalid"]);
  });

  it("tri par date de création croissant puis décroissant", async () => {
    await addContact("old@test.invalid", { createdAt: new Date("2026-01-01T10:00:00Z") });
    await addContact("new@test.invalid", { createdAt: new Date("2026-02-01T10:00:00Z") });
    expect(await emails({ sort: "created", dir: "asc" })).toEqual(["old@test.invalid", "new@test.invalid"]);
    expect(await emails({ sort: "created", dir: "desc" })).toEqual(["new@test.invalid", "old@test.invalid"]);
  });

  it("pagination avec filtre : total filtré, page corrigée, pages sans doublon", async () => {
    const base = Date.parse("2026-01-01T10:00:00Z");
    const rows = Array.from({ length: 55 }, (_, i) => ({
      workspaceId: ws.workspaceId,
      email: `p${i}@test.invalid`,
      type: i % 2 === 0 ? "client" : "prospect",
      createdAt: new Date(base + i * 1000),
    }));
    await db.insert(contacts).values(rows);

    const page1 = await listContacts(ws.ctx(), query({ types: ["client"] }));
    expect(page1).toMatchObject({ total: 28, totalPages: 1, page: 1 });
    expect(page1.items).toHaveLength(28);

    const all = await listContacts(ws.ctx(), query({ page: 2 }));
    expect(all).toMatchObject({ total: 55, totalPages: 2, page: 2 });
    expect(all.items).toHaveLength(5);

    const clamped = await listContacts(ws.ctx(), query({ types: ["client"], page: 9 }));
    expect(clamped.page).toBe(1);
    const empty = await listContacts(ws.ctx(), query({ q: "introuvable", page: 4 }));
    expect(empty).toMatchObject({ total: 0, totalPages: 1, page: 1, items: [] });
  });
});
