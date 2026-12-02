import { describe, expect, it } from "vitest";

import type { EmailContent } from "@/server/schemas/email-content";
import { emailContentSchema } from "@/server/schemas/email-content";

import { blockSummary, createBlock, moveItem, removeAt, sanitizeEmailContent, spansToPlain } from "./email-blocks";

const content = (blocks: EmailContent["blocks"]): EmailContent => ({ version: 1, firstNameFallback: "", blocks });

describe("moveItem", () => {
  it("déplace vers le haut et vers le bas", () => {
    expect(moveItem(["a", "b", "c"], 2, 1)).toEqual(["a", "c", "b"]);
    expect(moveItem(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"]);
  });
  it("ignore les bornes dépassées", () => {
    expect(moveItem(["a", "b"], 0, -1)).toEqual(["a", "b"]);
    expect(moveItem(["a", "b"], 1, 2)).toEqual(["a", "b"]);
  });
  it("retire un élément", () => {
    expect(removeAt(["a", "b", "c"], 1)).toEqual(["a", "c"]);
  });
});

describe("sanitizeEmailContent", () => {
  it("abandonne les blocs entièrement vides", () => {
    const clean = sanitizeEmailContent(
      content([
        createBlock("heading", "h"),
        createBlock("text", "t"),
        createBlock("button", "b"),
        createBlock("divider", "d"),
      ]),
    );
    expect(clean.blocks.map((block) => block.type)).toEqual(["divider"]);
  });
  it("retire les fragments vides et les liens vides", () => {
    const clean = sanitizeEmailContent(
      content([
        {
          id: "t",
          type: "text",
          items: [
            { kind: "paragraph", spans: [{ text: "Bonjour ", href: "  " }, { text: "" }, { variable: "firstName" }] },
          ],
        },
      ]),
    );
    const block = clean.blocks[0];
    expect(block?.type === "text" && block.items[0]).toEqual({
      kind: "paragraph",
      spans: [{ text: "Bonjour " }, { variable: "firstName" }],
    });
    expect(emailContentSchema.safeParse(clean).success).toBe(true);
  });
  it("garde un bouton à moitié rempli, que le serveur refusera", () => {
    const clean = sanitizeEmailContent(content([{ id: "b", type: "button", label: "Go", url: "" }]));
    expect(clean.blocks).toHaveLength(1);
    expect(emailContentSchema.safeParse(clean).success).toBe(false);
  });
  it("refuse un lien javascript", () => {
    const clean = sanitizeEmailContent(content([{ id: "b", type: "button", label: "Go", url: "javascript:alert(1)" }]));
    expect(emailContentSchema.safeParse(clean).success).toBe(false);
  });
});

describe("résumés", () => {
  it("écrit le prénom entre crochets", () => {
    expect(spansToPlain([{ text: "Bonjour " }, { variable: "firstName" }])).toBe("Bonjour [Prénom]");
  });
  it("résume un titre vide", () => {
    expect(blockSummary(createBlock("heading", "h"))).toBe("Titre vide");
  });
});
