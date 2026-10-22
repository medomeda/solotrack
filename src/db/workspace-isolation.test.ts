// Isolation inter-workspace et contraintes : la BASE elle-même doit refuser (SQLSTATE précis),
// indépendamment de tout filtre applicatif. 23503 = clé étrangère, 23505 = unicité, 23514 = CHECK.
import { sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

import { db } from "@/lib/db";
import { cleanup, count, createTestOrganization, createTestUser, sqlState, uniqueSuffix } from "@/test/helpers";

const FK = "23503";
const UNIQUE = "23505";
const CHECK = "23514";

type Workspace = { id: string; stageId: string; sourceId: string; tagId: string; contactId: string };

async function one(query: ReturnType<typeof sql>): Promise<string> {
  const result = await db.execute<{ id: string }>(query);
  const row = result.rows[0];
  if (!row) throw new Error("Aucune ligne renvoyée");
  return row.id;
}

const insertStage = (ws: string, name = `Etape ${uniqueSuffix()}`, color = "#aabbcc") =>
  db.execute(
    sql`insert into pipeline_stages (workspace_id, name, position, color) values (${ws}, ${name}, 0, ${color})`,
  );
const insertTag = (ws: string, name = `Tag ${uniqueSuffix()}`, color = "#aabbcc") =>
  db.execute(sql`insert into tags (workspace_id, name, color) values (${ws}, ${name}, ${color})`);
const insertSource = (ws: string, type = "form") =>
  db.execute(sql`insert into sources (workspace_id, name, type) values (${ws}, ${`Src ${uniqueSuffix()}`}, ${type})`);

function insertContact(
  ws: string,
  opts: { email?: string; type?: string; leadScore?: number; stageId?: string | null; sourceId?: string | null } = {},
) {
  const email = opts.email ?? `c-${uniqueSuffix()}@test.invalid`;
  return db.execute(sql`
    insert into contacts (workspace_id, email, type, lead_score, pipeline_stage_id, source_id)
    values (${ws}, ${email}, ${opts.type ?? "prospect"}, ${opts.leadScore ?? 0}, ${opts.stageId ?? null}, ${opts.sourceId ?? null})`);
}

const insertInteraction = (ws: string, contactId: string, type = "note", createdBy: string | null = null) =>
  db.execute(
    sql`insert into interactions (workspace_id, contact_id, type, created_by) values (${ws}, ${contactId}, ${type}, ${createdBy})`,
  );

const linkTag = (ws: string, contactId: string, tagId: string) =>
  db.execute(sql`insert into contact_tags (workspace_id, contact_id, tag_id) values (${ws}, ${contactId}, ${tagId})`);

async function buildWorkspace(): Promise<Workspace> {
  const id = await createTestOrganization();
  const stageId = await one(
    sql`insert into pipeline_stages (workspace_id, name, position) values (${id}, 'Nouveau', 0) returning id`,
  );
  const sourceId = await one(
    sql`insert into sources (workspace_id, name, type) values (${id}, 'Saisie', 'manual_entry') returning id`,
  );
  const tagId = await one(sql`insert into tags (workspace_id, name) values (${id}, 'Chaud') returning id`);
  const contactId = await one(
    sql`insert into contacts (workspace_id, email, pipeline_stage_id, source_id) values (${id}, ${`a-${uniqueSuffix()}@test.invalid`}, ${stageId}, ${sourceId}) returning id`,
  );
  return { id, stageId, sourceId, tagId, contactId };
}

describe("isolation inter-workspace (clés composites)", () => {
  let a: Workspace;
  let b: Workspace;

  beforeAll(async () => {
    a = await buildWorkspace();
    b = await buildWorkspace();
  });
  afterAll(cleanup);

  it("nominal : lier une étiquette de A à un contact de A fonctionne", async () => {
    expect(await sqlState(() => linkTag(a.id, a.contactId, a.tagId))).toBeNull();
  });

  it("refuse de lier une étiquette de B à un contact de A", async () => {
    expect(await sqlState(() => linkTag(a.id, a.contactId, b.tagId))).toBe(FK);
  });

  it("refuse de lier une étiquette de A à un contact de B", async () => {
    expect(await sqlState(() => linkTag(a.id, b.contactId, a.tagId))).toBe(FK);
  });

  it("refuse un contact de A avec une étape de B", async () => {
    expect(await sqlState(() => insertContact(a.id, { stageId: b.stageId }))).toBe(FK);
  });

  it("refuse un contact de A avec une origine de B", async () => {
    expect(await sqlState(() => insertContact(a.id, { sourceId: b.sourceId }))).toBe(FK);
  });

  it("refuse de déplacer un contact de A vers une étape de B (UPDATE)", async () => {
    const code = await sqlState(() =>
      db.execute(sql`update contacts set pipeline_stage_id = ${b.stageId} where id = ${a.contactId}`),
    );
    expect(code).toBe(FK);
  });

  it("refuse une interaction de A sur un contact de B, et inversement", async () => {
    expect(await sqlState(() => insertInteraction(a.id, b.contactId))).toBe(FK);
    expect(await sqlState(() => insertInteraction(b.id, a.contactId))).toBe(FK);
  });

  it("accepte une interaction dans le bon workspace", async () => {
    expect(await sqlState(() => insertInteraction(a.id, a.contactId))).toBeNull();
  });
});

describe("contraintes des contacts et des référentiels", () => {
  let a: Workspace;
  let b: Workspace;

  beforeAll(async () => {
    a = await buildWorkspace();
    b = await buildWorkspace();
  });
  afterAll(cleanup);

  it("refuse deux contacts de même email dans le même workspace", async () => {
    const email = `dup-${uniqueSuffix()}@test.invalid`;
    expect(await sqlState(() => insertContact(a.id, { email }))).toBeNull();
    expect(await sqlState(() => insertContact(a.id, { email }))).toBe(UNIQUE);
  });

  it("accepte le même email dans deux workspaces", async () => {
    const email = `shared-${uniqueSuffix()}@test.invalid`;
    expect(await sqlState(() => insertContact(a.id, { email }))).toBeNull();
    expect(await sqlState(() => insertContact(b.id, { email }))).toBeNull();
  });

  it.each([
    ["majuscules", "Majus-X@Test.invalid"],
    ["espace en début", " espace@test.invalid"],
    ["espace en fin", "espace@test.invalid "],
  ])("refuse un email non normalisé (%s)", async (_label, email) => {
    expect(await sqlState(() => insertContact(a.id, { email }))).toBe(CHECK);
  });

  it("refuse un email vide", async () => {
    expect(await sqlState(() => insertContact(a.id, { email: "" }))).toBe(CHECK);
  });

  it("refuse un type de contact inconnu", async () => {
    expect(await sqlState(() => insertContact(a.id, { type: "partenaire" }))).toBe(CHECK);
  });

  it.each(["prospect", "client", "student"])("accepte le type de contact %s", async (type) => {
    expect(await sqlState(() => insertContact(a.id, { type }))).toBeNull();
  });

  it("refuse un lead_score négatif et accepte zéro", async () => {
    expect(await sqlState(() => insertContact(a.id, { leadScore: -1 }))).toBe(CHECK);
    expect(await sqlState(() => insertContact(a.id, { leadScore: 0 }))).toBeNull();
  });

  it("refuse un type d'interaction inconnu et accepte un type réservé", async () => {
    expect(await sqlState(() => insertInteraction(a.id, a.contactId, "sms"))).toBe(CHECK);
    expect(await sqlState(() => insertInteraction(a.id, a.contactId, "call"))).toBeNull();
  });

  it("refuse un type d'origine inconnu et accepte un type valide", async () => {
    expect(await sqlState(() => insertSource(a.id, "telepathie"))).toBe(CHECK);
    expect(await sqlState(() => insertSource(a.id, "social_network"))).toBeNull();
  });

  it("refuse deux étapes de même nom dans un workspace, accepte dans deux workspaces", async () => {
    const name = `Meme ${uniqueSuffix()}`;
    expect(await sqlState(() => insertStage(a.id, name))).toBeNull();
    expect(await sqlState(() => insertStage(a.id, name))).toBe(UNIQUE);
    expect(await sqlState(() => insertStage(b.id, name))).toBeNull();
  });
});

describe("couleurs hexadécimales (CHECK à regex)", () => {
  let ws: string;

  beforeAll(async () => {
    ws = await createTestOrganization();
  });
  afterAll(cleanup);

  it.each(["#aabbcc", "#AABBCC", "#0a1B2c"])("accepte la couleur %s (tags et étapes)", async (color) => {
    expect(await sqlState(() => insertTag(ws, undefined, color))).toBeNull();
    expect(await sqlState(() => insertStage(ws, undefined, color))).toBeNull();
  });

  it.each(["red", "#abc", "aabbcc", "#aabbc", "#aabbccd", "#gggggg", ""])(
    "refuse la couleur %j (tags et étapes)",
    async (color) => {
      expect(await sqlState(() => insertTag(ws, undefined, color))).toBe(CHECK);
      expect(await sqlState(() => insertStage(ws, undefined, color))).toBe(CHECK);
    },
  );
});

describe("suppressions et cascades", () => {
  afterAll(cleanup);

  it("restrict : supprimer une étape qui porte des contacts est refusé", async () => {
    const w = await buildWorkspace();
    const code = await sqlState(() => db.execute(sql`delete from pipeline_stages where id = ${w.stageId}`));
    expect(code).toBe(FK);
    expect(await count("pipeline_stages", sql`id = ${w.stageId}`)).toBe(1);
  });

  it("restrict : supprimer une origine utilisée par un contact est refusé", async () => {
    const w = await buildWorkspace();
    expect(await sqlState(() => db.execute(sql`delete from sources where id = ${w.sourceId}`))).toBe(FK);
  });

  it("supprimer une étape sans contact réussit", async () => {
    const w = await buildWorkspace();
    await db.execute(sql`delete from contacts where id = ${w.contactId}`);
    expect(await sqlState(() => db.execute(sql`delete from pipeline_stages where id = ${w.stageId}`))).toBeNull();
  });

  it("supprimer un contact supprime ses interactions et ses liaisons d'étiquettes (pas l'étiquette)", async () => {
    const w = await buildWorkspace();
    await linkTag(w.id, w.contactId, w.tagId);
    await insertInteraction(w.id, w.contactId);
    await db.execute(sql`delete from contacts where id = ${w.contactId}`);
    expect(await count("interactions", sql`contact_id = ${w.contactId}`)).toBe(0);
    expect(await count("contact_tags", sql`contact_id = ${w.contactId}`)).toBe(0);
    expect(await count("tags", sql`id = ${w.tagId}`)).toBe(1);
  });

  it("supprimer une étiquette retire seulement les liaisons", async () => {
    const w = await buildWorkspace();
    await linkTag(w.id, w.contactId, w.tagId);
    await insertInteraction(w.id, w.contactId);
    await db.execute(sql`delete from tags where id = ${w.tagId}`);
    expect(await count("contact_tags", sql`tag_id = ${w.tagId}`)).toBe(0);
    expect(await count("contacts", sql`id = ${w.contactId}`)).toBe(1);
    expect(await count("interactions", sql`contact_id = ${w.contactId}`)).toBe(1);
  });

  it("supprimer une étiquette du workspace A ne touche pas les liaisons du workspace B", async () => {
    const wa = await buildWorkspace();
    const wb = await buildWorkspace();
    await linkTag(wa.id, wa.contactId, wa.tagId);
    await linkTag(wb.id, wb.contactId, wb.tagId);
    await db.execute(sql`delete from tags where id = ${wa.tagId}`);
    expect(await count("contact_tags", sql`workspace_id = ${wb.id}`)).toBe(1);
  });

  it("supprimer une organisation supprime toutes ses données, et celles-là seulement", async () => {
    const wa = await buildWorkspace();
    const wb = await buildWorkspace();
    for (const w of [wa, wb]) {
      await linkTag(w.id, w.contactId, w.tagId);
      await insertInteraction(w.id, w.contactId);
    }
    await db.execute(sql`delete from organization where id = ${wa.id}`);
    for (const table of ["contacts", "contact_tags", "interactions", "tags", "sources", "pipeline_stages"]) {
      expect(await count(table, sql`workspace_id = ${wa.id}`), table).toBe(0);
      expect(await count(table, sql`workspace_id = ${wb.id}`), table).toBe(1);
    }
  });

  it("supprimer un utilisateur met interactions.created_by à NULL sans supprimer l'interaction", async () => {
    const w = await buildWorkspace();
    const u = await createTestUser();
    const interactionId = await one(
      sql`insert into interactions (workspace_id, contact_id, type, created_by) values (${w.id}, ${w.contactId}, 'note', ${u.id}) returning id`,
    );
    await db.execute(sql`delete from "user" where id = ${u.id}`);
    const result = await db.execute<{ created_by: string | null }>(
      sql`select created_by from interactions where id = ${interactionId}`,
    );
    expect(result.rows).toHaveLength(1);
    expect(result.rows[0]?.created_by).toBeNull();
  });
});
