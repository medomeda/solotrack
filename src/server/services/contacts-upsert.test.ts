// Upsert par e-mail (POST /api/contacts) : création, enrichissement sans écrasement, course, erreurs.
import { and, eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts, interactions, pipelineStages } from "@/db/schema";
import { db } from "@/lib/db";
import { contactApiSchema } from "@/server/schemas/contacts-api";
import { upsertContactByEmail } from "@/server/services/contacts";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";

let ws: TestWorkspace;

beforeEach(async () => {
  ws = await createTestWorkspace("up");
});
afterEach(cleanup);

const newEmail = () => `api-${uniqueSuffix()}@test.invalid`;

/** Passe par le schéma Zod comme la route (normalisation de l'e-mail incluse). */
const parse = (input: Record<string, unknown>) => contactApiSchema.parse(input);

const rowsOf = (email: string) =>
  db
    .select()
    .from(contacts)
    .where(and(eq(contacts.workspaceId, ws.workspaceId), eq(contacts.email, email.trim().toLowerCase())));

const activitiesOf = (contactId: string) => db.select().from(interactions).where(eq(interactions.contactId, contactId));

describe("upsertContactByEmail : création", () => {
  it("e-mail inconnu : création (created: true) et Activité contact_created d'origine « api »", async () => {
    const email = newEmail();
    const result = await upsertContactByEmail(
      ws.ctx(),
      parse({ email, firstName: "Awa", lastName: "Diallo", phone: "0600000000" }),
    );
    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.created).toBe(true);

    const [row] = await rowsOf(email);
    expect(row).toMatchObject({
      id: result.data.id,
      firstName: "Awa",
      lastName: "Diallo",
      phone: "0600000000",
      type: "prospect",
      pipelineStageId: ws.stageIds[0],
    });
    const activities = await activitiesOf(result.data.id);
    expect(activities).toHaveLength(1);
    expect(activities[0]).toMatchObject({
      type: "contact_created",
      workspaceId: ws.workspaceId,
      metadata: { origin: "api" },
    });
  });

  it("étape absente : première étape par position", async () => {
    const email = newEmail();
    // Inversion des positions pour prouver que le tri se fait bien par `position` et non par ordre d'insertion
    await db
      .update(pipelineStages)
      .set({ position: 99 })
      .where(and(eq(pipelineStages.workspaceId, ws.workspaceId), eq(pipelineStages.id, ws.stageIds[0] as string)));
    await db
      .update(pipelineStages)
      .set({ position: 0 })
      .where(and(eq(pipelineStages.workspaceId, ws.workspaceId), eq(pipelineStages.id, ws.stageIds[2] as string)));

    const result = await upsertContactByEmail(ws.ctx(), parse({ email }));
    expect(result.success).toBe(true);
    const [row] = await rowsOf(email);
    expect(row?.pipelineStageId).toBe(ws.stageIds[2]);
  });

  it("étape et origine du workspace fournies : respectées", async () => {
    const email = newEmail();
    const result = await upsertContactByEmail(
      ws.ctx(),
      parse({ email, pipelineStageId: ws.stageIds[3], sourceId: ws.sourceId, type: "client" }),
    );
    expect(result.success).toBe(true);
    const [row] = await rowsOf(email);
    expect(row).toMatchObject({ pipelineStageId: ws.stageIds[3], sourceId: ws.sourceId, type: "client" });
  });

  it("workspace sans étape : NO_STAGE, rien créé", async () => {
    await db.delete(pipelineStages).where(eq(pipelineStages.workspaceId, ws.workspaceId));
    const email = newEmail();
    const result = await upsertContactByEmail(ws.ctx(), parse({ email }));
    expect(result).toMatchObject({ success: false, code: "NO_STAGE" });
    expect(await rowsOf(email)).toHaveLength(0);
    expect(await db.select().from(interactions).where(eq(interactions.workspaceId, ws.workspaceId))).toHaveLength(0);
  });
});

describe("upsertContactByEmail : enrichissement sans écrasement", () => {
  it("e-mail existant : created: false, aucun écrasement, une seule Activité", async () => {
    const email = newEmail();
    const first = await upsertContactByEmail(
      ws.ctx(),
      parse({ email, firstName: "Awa", lastName: "Diallo", type: "client", pipelineStageId: ws.stageIds[1] }),
    );
    if (!first.success) throw new Error("Première requête échouée");

    const second = await upsertContactByEmail(
      ws.ctx(),
      parse({
        email,
        firstName: "Autre",
        lastName: "Autre",
        phone: "0611111111",
        type: "student",
        pipelineStageId: ws.stageIds[4],
        consentAt: "2026-01-31T10:00:00Z",
        consentSource: "quiz",
      }),
    );
    expect(second).toMatchObject({ success: true, data: { id: first.data.id, created: false } });

    const [row] = await rowsOf(email);
    // Champs déjà renseignés : conservés. Type conservé. Étape déjà définie : conservée.
    expect(row).toMatchObject({
      firstName: "Awa",
      lastName: "Diallo",
      type: "client",
      pipelineStageId: ws.stageIds[1],
    });
    // Champs `null` : complétés
    expect(row?.phone).toBe("0611111111");
    expect(row?.consentSource).toBe("quiz");
    expect(row?.consentAt?.toISOString()).toBe("2026-01-31T10:00:00.000Z");
    expect(await rowsOf(email)).toHaveLength(1);
    // `contact_created` + `consent_recorded` (consentement explicite : date ET source, ADR 008 §3)
    expect((await activitiesOf(first.data.id)).map((a) => a.type).sort()).toEqual([
      "consent_recorded",
      "contact_created",
    ]);
  });

  it("complète les champs null (prénom, nom, téléphone, consentement, origine, étape) d'un contact incomplet", async () => {
    const { id, email } = await insertTestContact(ws, { stageId: undefined });
    const result = await upsertContactByEmail(
      ws.ctx(),
      parse({
        email,
        firstName: "Awa",
        lastName: "Diallo",
        phone: "0600000000",
        consentAt: "2026-02-01T08:30:00+01:00",
        consentSource: "formulaire",
        sourceId: ws.sourceId,
        pipelineStageId: ws.stageIds[2],
        type: "student",
      }),
    );
    expect(result).toMatchObject({ success: true, data: { id, created: false } });

    const [row] = await rowsOf(email);
    expect(row).toMatchObject({
      firstName: "Awa",
      lastName: "Diallo",
      phone: "0600000000",
      consentSource: "formulaire",
      sourceId: ws.sourceId,
      pipelineStageId: ws.stageIds[2],
      type: "prospect", // le type n'est jamais modifié
    });
    expect(row?.consentAt?.toISOString()).toBe("2026-02-01T07:30:00.000Z");
    // Seule Activité : le consentement explicite enregistré (unknown -> granted)
    expect((await activitiesOf(id)).map((a) => a.type)).toEqual(["consent_recorded"]);
    expect(row?.consentStatus).toBe("granted");
  });

  it("e-mail avec une autre casse et des espaces : même contact", async () => {
    const email = newEmail();
    const first = await upsertContactByEmail(ws.ctx(), parse({ email }));
    if (!first.success) throw new Error("Première requête échouée");

    const second = await upsertContactByEmail(ws.ctx(), parse({ email: `  ${email.toUpperCase()} ` }));
    expect(second).toMatchObject({ success: true, data: { id: first.data.id, created: false } });
    expect(await rowsOf(email)).toHaveLength(1);
  });

  it("workspace sans étape : l'enrichissement d'un contact existant reste possible", async () => {
    const { id, email } = await insertTestContact(ws, { stageId: ws.stageIds[0] });
    await db.update(contacts).set({ pipelineStageId: null }).where(eq(contacts.id, id));
    await db.delete(pipelineStages).where(eq(pipelineStages.workspaceId, ws.workspaceId));

    const result = await upsertContactByEmail(ws.ctx(), parse({ email, firstName: "Awa" }));
    expect(result).toMatchObject({ success: true, data: { id, created: false } });
    const [row] = await rowsOf(email);
    expect(row?.firstName).toBe("Awa");
    expect(row?.pipelineStageId).toBeNull();
  });
});

describe("upsertContactByEmail : références d'un autre workspace", () => {
  it("sourceId d'un autre workspace : NOT_FOUND, rien créé", async () => {
    const other = await createTestWorkspace("autre");
    const email = newEmail();
    const result = await upsertContactByEmail(ws.ctx(), parse({ email, sourceId: other.sourceId }));
    expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await rowsOf(email)).toHaveLength(0);
  });

  it("pipelineStageId d'un autre workspace : NOT_FOUND, rien créé", async () => {
    const other = await createTestWorkspace("autre");
    const email = newEmail();
    const result = await upsertContactByEmail(ws.ctx(), parse({ email, pipelineStageId: other.stageIds[0] }));
    expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    expect(await rowsOf(email)).toHaveLength(0);
  });

  it("références étrangères sur un contact existant : NOT_FOUND, contact inchangé", async () => {
    const other = await createTestWorkspace("autre");
    const { id, email } = await insertTestContact(ws);
    const result = await upsertContactByEmail(ws.ctx(), parse({ email, firstName: "Awa", sourceId: other.sourceId }));
    expect(result).toMatchObject({ success: false, code: "NOT_FOUND" });
    const [row] = await db.select().from(contacts).where(eq(contacts.id, id));
    expect(row?.firstName).toBeNull();
    expect(row?.sourceId).toBeNull();
  });

  it("identifiant inexistant : même réponse NOT_FOUND", async () => {
    const result = await upsertContactByEmail(ws.ctx(), parse({ email: newEmail(), sourceId: UNKNOWN_ID }));
    expect(result).toMatchObject({ success: false, code: "NOT_FOUND", error: "Introuvable" });
  });
});

describe("upsertContactByEmail : concurrence", () => {
  it("deux appels simultanés avec le même e-mail : un contact, une Activité, un created: true et un created: false", async () => {
    const email = newEmail();
    const results = await Promise.all([
      upsertContactByEmail(ws.ctx(), parse({ email, firstName: "A" })),
      upsertContactByEmail(ws.ctx(), parse({ email, lastName: "B" })),
    ]);
    for (const r of results) expect(r.success).toBe(true);
    const createdFlags = results.map((r) => (r.success ? r.data.created : null)).sort();
    expect(createdFlags).toEqual([false, true]);

    const rows = await rowsOf(email);
    expect(rows).toHaveLength(1);
    const id = rows[0]?.id as string;
    expect(results.every((r) => r.success && r.data.id === id)).toBe(true);
    expect(await activitiesOf(id)).toHaveLength(1);
  });
});
