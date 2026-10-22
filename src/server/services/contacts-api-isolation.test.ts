// Isolation de POST /api/contacts (upsert par e-mail) : ISO-17 et ISO-18 au niveau du service.
// (ISO-18, volet « workspaceId dans le corps refusé », est couvert par route.test.ts.)
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, interactions } from "@/db/schema";
import { db } from "@/lib/db";
import { contactApiSchema } from "@/server/schemas/contacts-api";
import { upsertContactByEmail } from "@/server/services/contacts";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

let a: TestWorkspace;
let b: TestWorkspace;

beforeEach(async () => {
  a = await createTestWorkspace("a");
  b = await createTestWorkspace("b");
});
afterEach(cleanup);

const parse = (input: Record<string, unknown>) => contactApiSchema.parse(input);
const newEmail = () => `iso-${uniqueSuffix()}@test.invalid`;
const rowsIn = (ws: TestWorkspace) => db.select().from(contacts).where(eq(contacts.workspaceId, ws.workspaceId));

describe("isolation de l'upsert par e-mail", () => {
  it("ISO-17 : e-mail existant seulement dans B -> création dans A, contact de B inchangé", async () => {
    const email = newEmail();
    const inB = await upsertContactByEmail(b.ctx(), parse({ email }));
    if (!inB.success) throw new Error("Contact de B non créé");
    const before = (await db.select().from(contacts).where(eq(contacts.id, inB.data.id)))[0];
    const activitiesBefore = await db.select().from(interactions).where(eq(interactions.workspaceId, b.workspaceId));

    const inA = await upsertContactByEmail(a.ctx(), parse({ email, firstName: "Awa", phone: "0600000000" }));
    expect(inA.success).toBe(true);
    if (!inA.success) return;
    expect(inA.data.created).toBe(true);
    expect(inA.data.id).not.toBe(inB.data.id);

    const rowsA = await rowsIn(a);
    expect(rowsA).toHaveLength(1);
    expect(rowsA[0]).toMatchObject({ id: inA.data.id, workspaceId: a.workspaceId, email, firstName: "Awa" });

    // B : ligne strictement identique, aucune Activité ajoutée
    const after = (await db.select().from(contacts).where(eq(contacts.id, inB.data.id)))[0];
    expect(after).toStrictEqual(before);
    expect(await db.select().from(interactions).where(eq(interactions.workspaceId, b.workspaceId))).toStrictEqual(
      activitiesBefore,
    );
  });

  it("ISO-18 : le même e-mail dans A et B donne deux contacts distincts ; A ne complète aucun champ de B", async () => {
    const email = newEmail();
    const inB = await upsertContactByEmail(b.ctx(), parse({ email, firstName: "Bintou" }));
    const inA1 = await upsertContactByEmail(a.ctx(), parse({ email, lastName: "Camara" }));
    if (!inB.success || !inA1.success) throw new Error("Création échouée");
    expect(inA1.data.created).toBe(true);
    expect(inA1.data.id).not.toBe(inB.data.id);

    // Second appel de A avec des valeurs pour les champs encore vides : seul le contact de A est complété
    const inA2 = await upsertContactByEmail(
      a.ctx(),
      parse({ email, phone: "0699999999", consentAt: "2026-03-01T00:00:00Z", consentSource: "quiz" }),
    );
    expect(inA2).toMatchObject({ success: true, data: { id: inA1.data.id, created: false } });

    const [rowB] = await db.select().from(contacts).where(eq(contacts.id, inB.data.id));
    expect(rowB).toMatchObject({
      workspaceId: b.workspaceId,
      firstName: "Bintou",
      lastName: null,
      phone: null,
      consentAt: null,
      consentSource: null,
    });
    const [rowA] = await db.select().from(contacts).where(eq(contacts.id, inA1.data.id));
    expect(rowA).toMatchObject({
      workspaceId: a.workspaceId,
      lastName: "Camara",
      phone: "0699999999",
      consentSource: "quiz",
    });

    expect(await rowsIn(a)).toHaveLength(1);
    expect(await rowsIn(b)).toHaveLength(1);
  });

  it("une origine ou une étape de B ne peut pas être rattachée à un contact de A", async () => {
    const email = newEmail();
    const bySource = await upsertContactByEmail(a.ctx(), parse({ email, sourceId: b.sourceId }));
    const byStage = await upsertContactByEmail(a.ctx(), parse({ email, pipelineStageId: b.stageIds[0] }));
    expect(bySource).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(byStage).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await rowsIn(a)).toHaveLength(0);
  });
});
