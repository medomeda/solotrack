// Garde-fou « emplacement à remplacer » (ADR 008 §19, spec Phase 3 §12 bis.3) : fonction pure, sans base.
import { describe, expect, it } from "vitest";

import { findPlaceholders, isPlaceholderUrl, placeholderIssues } from "@/lib/email-placeholders";
import type { EmailBlock, EmailContent } from "@/server/schemas/email-content";

const PH = "[Date de l'atelier]";

function doc(blocks: EmailBlock[], firstNameFallback = ""): EmailContent {
  return { version: 1, firstNameFallback, blocks };
}
const base = { subject: "Objet", previewText: null as string | null, content: doc([]) as EmailContent | null };
const messages = (input: Partial<typeof base>) => placeholderIssues({ ...base, ...input }).map((i) => i.message);
const zones = (input: Partial<typeof base>) => placeholderIssues({ ...base, ...input }).map((i) => i.zone);

describe("findPlaceholders", () => {
  it("trouve les emplacements, crochets compris, dédoublonnés, dans l'ordre", () => {
    expect(findPlaceholders(`Le ${PH}, de [heure] à [fin] ; ${PH}`)).toEqual([PH, "[heure]", "[fin]"]);
  });

  it.each([
    ["[1]"],
    ["[]"],
    ["[ ]"],
    ["[12/03]"],
    ["[ - ]"],
    ["[Date\nde l'atelier]"],
    ["[Date\r\nde l'atelier]"],
    [`[${"a".repeat(201)}]`],
    ["Sans crochets"],
    ["[ouvert sans fin"],
  ])("ignore %j", (text) => {
    expect(findPlaceholders(text)).toEqual([]);
  });

  it("accepte 200 caractères, lettres accentuées et autres alphabets", () => {
    expect(findPlaceholders(`[${"a".repeat(200)}]`)).toHaveLength(1);
    expect(findPlaceholders("[Élément 1]")).toEqual(["[Élément 1]"]);
    expect(findPlaceholders("[日付]")).toEqual(["[日付]"]);
  });

  it("crochets imbriqués : seul l'emplacement intérieur compte", () => {
    expect(findPlaceholders("[a [mois] b]")).toEqual(["[mois]"]);
  });
});

describe("isPlaceholderUrl", () => {
  it.each([
    ["https://lien-a-remplacer.invalid/x", true],
    ["https://EXEMPLE.INVALID", true],
    ["http://sous.domaine.invalid/chemin?q=1", true],
    ["https://exemple.invalid./x", true],
    ["https://exemple.fr", false],
    ["https://invalid.exemple.fr/x", false],
    ["https://exemple.fr/lien.invalid", false],
    ["pas une url", false],
    ["", false],
  ])("%j -> %s", (url, expected) => {
    expect(isPlaceholderUrl(url)).toBe(expected);
  });
});

describe("placeholderIssues : zones analysées", () => {
  it("objet", () => {
    expect(placeholderIssues({ ...base, subject: `Atelier ${PH}` })).toEqual([
      { zone: "subject", message: `L'objet contient un emplacement à remplacer : ${PH}.` },
    ]);
  });

  it("texte d'aperçu", () => {
    expect(placeholderIssues({ ...base, previewText: `Rendez-vous le ${PH}` })).toEqual([
      { zone: "previewText", message: `Le texte d'aperçu contient un emplacement à remplacer : ${PH}.` },
    ]);
  });

  const contentCases: Array<[string, EmailContent]> = [
    ["valeur de remplacement du prénom", doc([], PH)],
    ["titre", doc([{ id: "h", type: "heading", text: `Le ${PH}` }])],
    ["paragraphe", doc([{ id: "t", type: "text", items: [{ kind: "paragraph", spans: [{ text: `Le ${PH}.` }] }] }])],
    [
      "élément de liste",
      doc([
        {
          id: "t",
          type: "text",
          items: [{ kind: "bullets", items: [[{ text: "Rien" }], [{ text: `Quand : ${PH}` }]] }],
        },
      ]),
    ],
    ["libellé de bouton", doc([{ id: "b", type: "button", label: PH, url: "https://exemple.fr" }])],
  ];
  it.each(contentCases)("contenu : %s", (_, content) => {
    expect(placeholderIssues({ ...base, content })).toEqual([
      { zone: "content", message: `Le contenu contient un emplacement à remplacer : ${PH}.` },
    ]);
  });

  it("emplacement coupé entre deux empans (en partie en gras), variable comptée comme vide", () => {
    const content = doc([
      {
        id: "t",
        type: "text",
        items: [
          {
            kind: "paragraph",
            spans: [{ text: "Le [Date " }, { text: "de l'ate", bold: true }, { text: "lier]" }],
          },
          { kind: "paragraph", spans: [{ text: "[pré" }, { variable: "firstName" }, { text: "nom]" }] },
        ],
      },
    ]);
    expect(messages({ content })).toEqual([`Le contenu contient 2 emplacements à remplacer : ${PH}, [prénom].`]);
  });

  it("ne relie pas deux paragraphes ni deux éléments de liste", () => {
    const content = doc([
      {
        id: "t",
        type: "text",
        items: [
          { kind: "paragraph", spans: [{ text: "[Date" }] },
          { kind: "paragraph", spans: [{ text: "atelier]" }] },
          { kind: "bullets", items: [[{ text: "[a" }], [{ text: "b]" }]] },
        ],
      },
    ]);
    expect(placeholderIssues({ ...base, content })).toEqual([]);
  });

  it("ignore le nom de la Campagne (non transmis) et les faux positifs [1], [], [ ]", () => {
    expect(
      placeholderIssues({
        subject: "Rappel [1]",
        previewText: "Note []",
        content: doc([{ id: "h", type: "heading", text: "Titre [ ]" }]),
      }),
    ).toEqual([]);
  });

  it("contenu illisible (null) : seuls l'objet et l'aperçu sont analysés", () => {
    expect(zones({ subject: "[a]", previewText: "[b]", content: null })).toEqual(["subject", "previewText"]);
  });

  it("brouillon complet sans emplacement : aucun problème", () => {
    const content = doc([
      { id: "h", type: "heading", text: "Les nouvelles de mars" },
      {
        id: "t",
        type: "text",
        items: [{ kind: "paragraph", spans: [{ text: "Lire", href: "https://exemple.fr/a" }] }],
      },
      { id: "b", type: "button", label: "Lire", url: "https://exemple.fr" },
    ]);
    expect(placeholderIssues({ subject: "Mars", previewText: "Mars", content })).toEqual([]);
  });
});

describe("placeholderIssues : format des messages", () => {
  it("singulier, pluriel, troncature à 3 emplacements", () => {
    expect(messages({ subject: "[mois]" })).toEqual(["L'objet contient un emplacement à remplacer : [mois]."]);
    expect(messages({ subject: "[mois] et [sujet]" })).toEqual([
      "L'objet contient 2 emplacements à remplacer : [mois], [sujet].",
    ]);
    expect(messages({ previewText: "[a] [b] [c]" })).toEqual([
      "Le texte d'aperçu contient 3 emplacements à remplacer : [a], [b], [c].",
    ]);
    const content = doc([
      { id: "h", type: "heading", text: PH },
      {
        id: "t",
        type: "text",
        items: [{ kind: "paragraph", spans: [{ text: "de [heure de début] à [heure de fin], [lieu], [prix]" }] }],
      },
    ]);
    expect(messages({ content })).toEqual([
      `Le contenu contient 5 emplacements à remplacer : ${PH}, [heure de début], [heure de fin]…`,
    ]);
  });

  it("dédoublonne dans tout le contenu", () => {
    const content = doc([
      { id: "h", type: "heading", text: "[Votre prénom]" },
      { id: "t", type: "text", items: [{ kind: "paragraph", spans: [{ text: "[Votre prénom]" }] }] },
    ]);
    expect(messages({ content })).toEqual(["Le contenu contient un emplacement à remplacer : [Votre prénom]."]);
  });

  it("liens : un message par bouton, au plus 3, puis « Et N autres liens à remplacer. »", () => {
    const button = (n: number): EmailBlock => ({
      id: `b${n}`,
      type: "button",
      label: `Bouton ${n}`,
      url: `https://lien-a-remplacer.invalid/${n}`,
    });
    expect(messages({ content: doc([button(1)]) })).toEqual([
      "Le bouton « Bouton 1 » pointe vers un lien à remplacer.",
    ]);
    expect(messages({ content: doc([1, 2, 3, 4].map(button)) })).toEqual([
      "Le bouton « Bouton 1 » pointe vers un lien à remplacer.",
      "Le bouton « Bouton 2 » pointe vers un lien à remplacer.",
      "Le bouton « Bouton 3 » pointe vers un lien à remplacer.",
      "Et 1 autre lien à remplacer.",
    ]);
    expect(messages({ content: doc([1, 2, 3, 4, 5].map(button)) }).at(-1)).toBe("Et 2 autres liens à remplacer.");
    expect(messages({ content: doc([{ id: "b", type: "button", label: " ", url: "https://x.invalid" }]) })).toEqual([
      "Un bouton pointe vers un lien à remplacer.",
    ]);
  });

  it("lien du texte : texte du lien cité (40 caractères), empans du même lien réunis", () => {
    const content = doc([
      {
        id: "t",
        type: "text",
        items: [
          {
            kind: "paragraph",
            spans: [
              { text: "Voir " },
              { text: "le pro", href: "https://lien-a-remplacer.invalid/p" },
              { text: "gramme", href: "https://lien-a-remplacer.invalid/p", bold: true },
              { text: " ou " },
              { text: "notre site", href: "https://exemple.fr" },
            ],
          },
          {
            kind: "bullets",
            items: [[{ text: "a".repeat(50), href: "https://y.invalid/z" }]],
          },
        ],
      },
    ]);
    expect(placeholderIssues({ ...base, content })).toEqual([
      { zone: "links", message: "Un lien du texte est à remplacer (« le programme »)." },
      { zone: "links", message: `Un lien du texte est à remplacer (« ${"a".repeat(40)}… »).` },
    ]);
  });

  it("ordre des zones : objet, aperçu, contenu, liens", () => {
    expect(
      zones({
        subject: "[a]",
        previewText: "[b]",
        content: doc([{ id: "b", type: "button", label: "[c]", url: "https://x.invalid" }]),
      }),
    ).toEqual(["subject", "previewText", "content", "links"]);
  });
});
