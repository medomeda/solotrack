import { describe, expect, it } from "vitest";

import { contactApiSchema } from "@/server/schemas/contacts-api";

describe("contactApiSchema", () => {
  it("normalise l'e-mail et met les champs absents à null", () => {
    const parsed = contactApiSchema.safeParse({ email: "  Jean@Example.COM " });
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data.email).toBe("jean@example.com");
    expect(parsed.data.firstName).toBeNull();
    expect(parsed.data.phone).toBeNull();
    expect(parsed.data.consentAt).toBeUndefined();
  });

  it("refuse la clé workspaceId (objet strict)", () => {
    const parsed = contactApiSchema.safeParse({
      email: "a@b.fr",
      workspaceId: "11111111-1111-4111-8111-111111111111",
    });
    expect(parsed.success).toBe(false);
  });

  it("refuse toute autre clé inconnue", () => {
    expect(contactApiSchema.safeParse({ email: "a@b.fr", leadScore: 5 }).success).toBe(false);
  });

  it.each(["", "pas-un-mail", "a@", undefined, 42])("refuse l'e-mail %s", (email) => {
    expect(contactApiSchema.safeParse({ email }).success).toBe(false);
  });

  it("refuse un type inconnu", () => {
    expect(contactApiSchema.safeParse({ email: "a@b.fr", type: "alien" }).success).toBe(false);
  });

  it("accepte un type connu", () => {
    expect(contactApiSchema.safeParse({ email: "a@b.fr", type: "client" }).success).toBe(true);
  });

  it("refuse un sourceId ou un pipelineStageId qui n'est pas un UUID", () => {
    expect(contactApiSchema.safeParse({ email: "a@b.fr", sourceId: "abc" }).success).toBe(false);
    expect(contactApiSchema.safeParse({ email: "a@b.fr", pipelineStageId: "1" }).success).toBe(false);
  });

  it("convertit une date de consentement ISO 8601 et refuse le reste", () => {
    const ok = contactApiSchema.safeParse({ email: "a@b.fr", consentAt: "2026-01-31T10:00:00Z" });
    expect(ok.success).toBe(true);
    if (ok.success) expect(ok.data.consentAt?.toISOString()).toBe("2026-01-31T10:00:00.000Z");
    expect(contactApiSchema.safeParse({ email: "a@b.fr", consentAt: "demain" }).success).toBe(false);
    expect(contactApiSchema.safeParse({ email: "a@b.fr", consentAt: "2026-13-45T00:00:00Z" }).success).toBe(false);
  });

  it("refuse une source de consentement de plus de 100 caractères", () => {
    expect(contactApiSchema.safeParse({ email: "a@b.fr", consentSource: "x".repeat(101) }).success).toBe(false);
    expect(contactApiSchema.safeParse({ email: "a@b.fr", consentSource: "x".repeat(100) }).success).toBe(true);
  });
});
