// Filtre « Canal » (ADR 007 §6) — base blm_test : Liste, export, Segments (dont ancien Segment sans critère Canal),
// lien « Voir les contacts » du tableau, isolation entre workspaces.
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { segments } from "@/db/schema";
import { db } from "@/lib/db";
import {
  CONTACT_CHANNEL_NONE,
  type ContactListQuery,
  DEFAULT_CONTACT_LIST_QUERY,
  parseContactListQuery,
} from "@/server/schemas/contact-filters";
import { exportContactsSchema } from "@/server/schemas/contact-import";
import { parseDashboardPeriod } from "@/server/schemas/dashboard-period";
import { createSegmentSchema, parseStoredSegmentFilters } from "@/server/schemas/segments";
import { getAttributionStats } from "@/server/services/attribution";
import { exportContacts } from "@/server/services/contact-export";
import { listContacts } from "@/server/services/contacts";
import { createSegment, getSegment, listSegments } from "@/server/services/segments";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

let a: TestWorkspace;
let b: TestWorkspace;

beforeEach(async () => {
  a = await createTestWorkspace("chf-a");
  b = await createTestWorkspace("chf-b");
});
afterEach(cleanup);

const query = (overrides: Partial<ContactListQuery>): ContactListQuery => ({
  ...DEFAULT_CONTACT_LIST_QUERY,
  ...overrides,
});

async function emails(ws: TestWorkspace, overrides: Partial<ContactListQuery>): Promise<string[]> {
  return (await listContacts(ws.ctx(), query(overrides))).items.map((item) => item.email).sort();
}

async function seed(ws: TestWorkspace) {
  await insertTestContact(ws, { email: "fb1@t.invalid", values: { acquisitionChannel: "facebook", type: "client" } });
  await insertTestContact(ws, { email: "fb2@t.invalid", values: { acquisitionChannel: "facebook" } });
  await insertTestContact(ws, {
    email: "wa@t.invalid",
    values: { acquisitionChannel: "whatsapp", isAcquisitionDeclared: true },
  });
  await insertTestContact(ws, { email: "none1@t.invalid" });
  await insertTestContact(ws, { email: "none2@t.invalid", values: { type: "client" } });
}

describe("URL <-> filtre « Canal »", () => {
  it("`channel` répétable ; valeurs inconnues ignorées ; `none` accepté", () => {
    const parsed = parseContactListQuery(
      new URLSearchParams("channel=facebook&channel=none&channel=rouge&channel=facebook"),
    );
    expect(parsed.channels).toEqual(["facebook", CONTACT_CHANNEL_NONE]);
    expect(parseContactListQuery(new URLSearchParams("")).channels).toEqual([]);
  });
});

describe("Liste filtrée par canal", () => {
  beforeEach(async () => {
    await seed(a);
  });

  it("un canal", async () => {
    expect(await emails(a, { channels: ["facebook"] })).toEqual(["fb1@t.invalid", "fb2@t.invalid"]);
  });

  it("plusieurs canaux : OU", async () => {
    expect(await emails(a, { channels: ["facebook", "whatsapp"] })).toHaveLength(3);
  });

  it("`none` = Non attribué, seul ou avec un canal", async () => {
    expect(await emails(a, { channels: [CONTACT_CHANNEL_NONE] })).toEqual(["none1@t.invalid", "none2@t.invalid"]);
    expect(await emails(a, { channels: [CONTACT_CHANNEL_NONE, "whatsapp"] })).toEqual([
      "none1@t.invalid",
      "none2@t.invalid",
      "wa@t.invalid",
    ]);
  });

  it("combinable avec les autres facettes (ET)", async () => {
    expect(await emails(a, { channels: ["facebook"], types: ["client"] })).toEqual(["fb1@t.invalid"]);
    expect(await emails(a, { channels: [CONTACT_CHANNEL_NONE], types: ["client"] })).toEqual(["none2@t.invalid"]);
    expect(await emails(a, { channels: ["whatsapp"], types: ["client"] })).toEqual([]);
  });

  it("aucune facette : tous les contacts (le filtre ne restreint pas par défaut)", async () => {
    expect(await emails(a, {})).toHaveLength(5);
  });
});

describe("export filtré par canal", () => {
  it("n'exporte que les contacts du canal", async () => {
    await seed(a);
    const filter = exportContactsSchema.parse({ filter: { channels: ["whatsapp"] } }).filter;
    const result = await exportContacts(a.ctx("viewer"), { filter });
    expect(result.success && result.data.count).toBe(1);
    expect(result.success && result.data.csv).toContain("wa@t.invalid");
    expect(result.success && result.data.csv).not.toContain("fb1@t.invalid");
  });
});

describe("Segments", () => {
  it("critère Canal enregistré, relu et appliqué (effectif)", async () => {
    await seed(a);
    const data = createSegmentSchema.parse({ name: "Facebook ou rien", filters: { channels: ["facebook", "none"] } });
    const created = await createSegment(a.ctx(), data);
    if (!created.success) throw new Error("segment");
    expect(created.data.filters.channels).toEqual(["facebook", "none"]);
    expect(created.data.contactCount).toBe(4);
    expect(created.data.ignoredCount).toBe(0);
    expect((await getSegment(a.ctx("viewer"), created.data.id))?.contactCount).toBe(4);
  });

  it("un Segment enregistré avant 2.5 (jsonb sans `channels`) se recharge sans critère invalide", async () => {
    await seed(a);
    const [row] = await db
      .insert(segments)
      .values({
        workspaceId: a.workspaceId,
        name: "Ancien",
        filters: {
          q: "",
          types: ["client"],
          stageIds: [],
          sourceIds: [],
          tagIds: [],
          noTag: false,
          createdFrom: null,
          createdWithinDays: null,
          createdTo: null,
        },
        createdBy: a.userId,
      })
      .returning({ id: segments.id, filters: segments.filters });
    expect(row?.filters).not.toHaveProperty("channels");

    const parsed = parseStoredSegmentFilters(row?.filters);
    expect(parsed.invalidCount).toBe(0);
    expect(parsed.filters.channels).toEqual([]);
    expect(parsed.filters.types).toEqual(["client"]);

    const loaded = await getSegment(a.ctx(), row?.id ?? "");
    expect(loaded).toMatchObject({ ignoredCount: 0, contactCount: 2 });
    expect((await listSegments(a.ctx())).find((segment) => segment.name === "Ancien")).toMatchObject({
      ignoredCount: 0,
    });
  });

  it("un critère Canal illisible est remplacé par [] et compté comme invalide", () => {
    const parsed = parseStoredSegmentFilters({ channels: ["rouge"] });
    expect(parsed.invalidCount).toBe(1);
    expect(parsed.filters.channels).toEqual([]);
  });
});

describe("« Voir les contacts » : même compte que « Nouveaux contacts »", () => {
  it("/contacts?channel=<code>&from=&to= égale la colonne du tableau, y compris Non attribué", async () => {
    await seed(a);
    const period = parseDashboardPeriod({ periode: "7j" });
    const { rows } = await getAttributionStats(a.ctx(), period);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      const params = new URLSearchParams({
        channel: row.channel ?? CONTACT_CHANNEL_NONE,
        from: period.from,
        to: period.to,
      });
      const page = await listContacts(a.ctx(), parseContactListQuery(params));
      expect(page.total, String(row.channel)).toBe(row.newContacts);
    }
  });
});

describe("isolation : le filtre de A ne renvoie jamais un contact de B", () => {
  it("même canal et mêmes identifiants chez B", async () => {
    await seed(a);
    await insertTestContact(b, { email: "b-fb@t.invalid", values: { acquisitionChannel: "facebook" } });
    await insertTestContact(b, { email: "b-none@t.invalid" });

    expect(await emails(a, { channels: ["facebook"] })).toEqual(["fb1@t.invalid", "fb2@t.invalid"]);
    expect(await emails(a, { channels: [CONTACT_CHANNEL_NONE] })).not.toContain("b-none@t.invalid");
    // identifiants d'étape / d'origine de B glissés dans le filtre de A : rien ne ressort
    expect(await emails(a, { channels: ["facebook"], stageIds: b.stageIds, sourceIds: [b.sourceId] })).toEqual([]);

    const filter = exportContactsSchema.parse({ filter: { channels: ["facebook"] } }).filter;
    const exported = await exportContacts(a.ctx(), { filter });
    expect(exported.success && exported.data.csv).not.toContain("b-fb@t.invalid");
  });
});
