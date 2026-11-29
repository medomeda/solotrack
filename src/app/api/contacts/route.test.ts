// Route POST /api/contacts : appels directs avec de vrais objets Request (base blm_test, contexte workspace simulé).
// Ordre documenté : type de contenu (415) -> contexte (401) -> JSON (400) -> Zod (400) -> rôle (403) -> service.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import { contacts, interactions, pipelineStages } from "@/db/schema";
import { db } from "@/lib/db";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { cleanup, createTestWorkspace, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

const { getWorkspaceContext, revalidatePath } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath }));

import { DELETE, GET, HEAD, OPTIONS, PATCH, POST, PUT } from "./route";

const UNKNOWN_ID = "00000000-0000-4000-8000-000000000000";
const URL_CONTACTS = "http://localhost/api/contacts";

let ws: TestWorkspace;

function actAs(role: WorkspaceRole | null) {
  getWorkspaceContext.mockResolvedValue(role ? ws.ctx(role) : null);
}

const newEmail = () => `route-${uniqueSuffix()}@test.invalid`;

function jsonRequest(body: unknown, contentType = "application/json"): Request {
  return new Request(URL_CONTACTS, {
    method: "POST",
    headers: { "content-type": contentType },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

async function call(body: unknown, contentType?: string) {
  const response = await POST(jsonRequest(body, contentType));
  const text = await response.text();
  return {
    status: response.status,
    headers: response.headers,
    text,
    json: text ? (JSON.parse(text) as unknown) : null,
  };
}

const countContacts = async () =>
  (await db.select({ id: contacts.id }).from(contacts).where(eq(contacts.workspaceId, ws.workspaceId))).length;

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  revalidatePath.mockReset();
  ws = await createTestWorkspace("route");
  actAs("admin");
});
afterEach(async () => {
  vi.restoreAllMocks();
  await cleanup();
});

describe("POST /api/contacts : succès", () => {
  it("201 à la création puis 200 sans écrasement", async () => {
    const email = newEmail();
    const first = await call({ email, firstName: "Awa" });
    expect(first.status).toBe(201);
    expect(first.json).toMatchObject({ success: true, data: { created: true } });

    const second = await call({ email: email.toUpperCase(), firstName: "Autre", phone: "0600000000" });
    expect(second.status).toBe(200);
    expect(second.json).toMatchObject({ success: true, data: { created: false } });

    const rows = await db.select().from(contacts).where(eq(contacts.workspaceId, ws.workspaceId));
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ firstName: "Awa", phone: "0600000000" });
    expect(await db.select().from(interactions).where(eq(interactions.workspaceId, ws.workspaceId))).toHaveLength(1);
    expect(revalidatePath).toHaveBeenCalledWith("/contacts");
  });

  it("accepte « application/json; charset=utf-8 »", async () => {
    const result = await call({ email: newEmail() }, "application/json; charset=utf-8");
    expect(result.status).toBe(201);
  });

  it("l'éditeur peut écrire", async () => {
    actAs("editor");
    expect((await call({ email: newEmail() })).status).toBe(201);
  });
});

describe("POST /api/contacts : erreurs", () => {
  it("415 : type de contenu autre que JSON, aucun effet", async () => {
    for (const type of ["text/plain", "application/x-www-form-urlencoded", "multipart/form-data"]) {
      const result = await call(JSON.stringify({ email: newEmail() }), type);
      expect(result.status).toBe(415);
    }
    expect(await countContacts()).toBe(0);
    // Sans en-tête Content-Type du tout
    const bare = await POST(new Request(URL_CONTACTS, { method: "POST", body: "{}" }));
    expect(bare.status).toBe(415);
  });

  it("401 : pas de contexte workspace, aucun effet", async () => {
    actAs(null);
    const email = newEmail();
    const result = await call({ email });
    expect(result.status).toBe(401);
    expect(result.json).toMatchObject({ success: false, code: "UNAUTHORIZED" });
    expect(await countContacts()).toBe(0);
  });

  it("400 : JSON illisible", async () => {
    const result = await call("{ pas du json");
    expect(result.status).toBe(400);
    expect(result.json).toMatchObject({ success: false, code: "VALIDATION" });
    expect((await call("")).status).toBe(400);
  });

  it.each([
    ["e-mail invalide", { email: "a@b" }],
    ["e-mail absent", { firstName: "Awa" }],
    ["e-mail vide", { email: "" }],
    ["double arobase", { email: "a@@b.fr" }],
    ["espace interne", { email: "jean dupont@x.fr" }],
    ["corps non objet", ["email"]],
    ["clé workspaceId", { email: "ok@test.invalid", workspaceId: UNKNOWN_ID }],
    ["clé inconnue", { email: "ok@test.invalid", role: "admin" }],
    ["date de consentement sans fuseau", { email: "ok@test.invalid", consentAt: "2026-01-31T10:00:00" }],
    ["date de consentement non ISO", { email: "ok@test.invalid", consentAt: "demain" }],
    ["type inconnu", { email: "ok@test.invalid", type: "vip" }],
    ["sourceId non UUID", { email: "ok@test.invalid", sourceId: "abc" }],
    ["prénom trop long", { email: "ok@test.invalid", firstName: "x".repeat(101) }],
  ])("400 : %s", async (_label, body) => {
    const result = await call(body);
    expect(result.status).toBe(400);
    expect(result.json).toMatchObject({ success: false, code: "VALIDATION" });
    expect(await countContacts()).toBe(0);
  });

  it("une clé workspaceId d'un autre workspace n'est jamais prise en compte", async () => {
    const other = await createTestWorkspace("other");
    const result = await call({ email: newEmail(), workspaceId: other.workspaceId });
    expect(result.status).toBe(400);
    expect(await countContacts()).toBe(0);
    expect(await db.select().from(contacts).where(eq(contacts.workspaceId, other.workspaceId))).toHaveLength(0);
  });

  it("403 : rôle lecture seule (viewer), aucun effet", async () => {
    actAs("viewer");
    const result = await call({ email: newEmail() });
    expect(result.status).toBe(403);
    expect(result.json).toMatchObject({ success: false, code: "FORBIDDEN" });
    expect(await countContacts()).toBe(0);
    expect(await db.select().from(interactions).where(eq(interactions.workspaceId, ws.workspaceId))).toHaveLength(0);
  });

  it("ordre : un viewer avec un corps invalide reçoit 400 (Zod avant le rôle), un viewer avec un corps valide 403", async () => {
    actAs("viewer");
    expect((await call({ email: "pas-un-email" })).status).toBe(400);
    expect((await call("{ illisible")).status).toBe(400);
    expect((await call({ email: newEmail() })).status).toBe(403);
  });

  it("ordre : sans contexte, 415 prime sur 401, et 401 prime sur 400", async () => {
    actAs(null);
    expect((await call({ email: newEmail() }, "text/plain")).status).toBe(415);
    expect((await call("{ illisible")).status).toBe(401);
  });

  it("404 : sourceId ou pipelineStageId hors workspace", async () => {
    const other = await createTestWorkspace("other");
    const bySource = await call({ email: newEmail(), sourceId: other.sourceId });
    const byStage = await call({ email: newEmail(), pipelineStageId: other.stageIds[0] });
    expect(bySource.status).toBe(404);
    expect(byStage.status).toBe(404);
    expect(bySource.json).toMatchObject({ success: false, code: "NOT_FOUND", error: "Introuvable" });
    expect(await countContacts()).toBe(0);
  });

  it("422 NO_STAGE : workspace sans étape", async () => {
    await db.delete(pipelineStages).where(eq(pipelineStages.workspaceId, ws.workspaceId));
    const result = await call({ email: newEmail() });
    expect(result.status).toBe(422);
    expect(result.json).toMatchObject({ success: false, code: "NO_STAGE" });
    expect(await countContacts()).toBe(0);
  });

  it("500 : erreur interne sans trace ni message interne", async () => {
    const secret = "mot de passe de la base: hunter2";
    // Panne simulée sur la transaction de l'upsert (le service lit et écrit dans une seule transaction)
    const spy = vi.spyOn(db, "transaction").mockImplementation(() => {
      throw new Error(secret);
    });
    const result = await call({ email: newEmail() });
    spy.mockRestore();
    expect(result.status).toBe(500);
    expect(result.json).toEqual({ success: false, error: "Erreur serveur", code: "INTERNAL" });
    expect(result.text).not.toContain("hunter2");
  });
});

describe("POST /api/contacts : corps d'erreur", () => {
  it("jamais de trace, de chemin de fichier ni de détail interne", async () => {
    const responses = [
      await call({ email: "a@b" }),
      await call("{ x"),
      await call({ email: newEmail() }, "text/plain"),
      await call({ email: newEmail(), sourceId: UNKNOWN_ID }),
    ];
    for (const r of responses) {
      expect(Object.keys(r.json as object).sort()).toEqual(["code", "error", "success"]);
      expect(r.text).not.toMatch(/stack|\bat \w|node_modules|\.ts\b|ZodError|issues|SELECT|INSERT|postgres/i);
    }
  });
});

describe("autres méthodes HTTP", () => {
  it.each([
    ["GET", GET],
    ["PUT", PUT],
    ["PATCH", PATCH],
    ["DELETE", DELETE],
    ["OPTIONS", OPTIONS],
    ["HEAD", HEAD],
  ])("405 avec Allow: POST pour %s", async (method, handler) => {
    const response = await handler();
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("POST");
    expect(method).toBeTruthy();
    expect(await countContacts()).toBe(0);
  });

  it("le corps d'un 405 ne contient aucun détail interne", async () => {
    const body: unknown = await GET().json();
    expect(body).toMatchObject({ success: false });
    expect(Object.keys(body as object).sort()).toEqual(["code", "error", "success"]);
  });
});
