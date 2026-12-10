// Sonde « prête » (ADR 010 §6) : SELECT 1 sur la base de test ; base injoignable simulée par un `db.execute` qui échoue
// ou ne répond pas.
import { afterEach, describe, expect, it, vi } from "vitest";

import { resolveProxyDecision } from "@/lib/auth-redirect";
import { db } from "@/lib/db";

import { DELETE, GET, PATCH, POST, PUT } from "./route";

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("GET /api/ready", () => {
  it("base joignable : 200 {status: ok} sans cache", async () => {
    const response = await GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("cache-control")).toBe("no-store");
  });

  it("base injoignable : 503 {status: unavailable}, aucun détail de l'erreur", async () => {
    vi.spyOn(db, "execute").mockRejectedValue(new Error("connect ECONNREFUSED 10.0.0.5:5432 (détail interne)"));
    const write = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const response = await GET();
    expect(response.status).toBe(503);
    const body = await response.text();
    expect(JSON.parse(body)).toEqual({ status: "unavailable" });
    expect(body).not.toContain("ECONNREFUSED");
    expect(response.headers.get("cache-control")).toBe("no-store");
    // Journal : nom de l'erreur seulement
    const logged = write.mock.calls.map(([chunk]) => String(chunk)).join("");
    expect(logged).toContain("health.ready_failed");
    expect(logged).not.toContain("ECONNREFUSED");
  });

  it("base qui ne répond pas : 503 au bout de 2 s", async () => {
    vi.useFakeTimers();
    const never = new Promise<never>(() => undefined);
    vi.spyOn(db, "execute").mockReturnValue(never as unknown as ReturnType<typeof db.execute>);
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    const pending = GET();
    await vi.advanceTimersByTimeAsync(2_000);
    const response = await pending;
    expect(response.status).toBe(503);
  });

  it.each([
    ["POST", POST],
    ["PUT", PUT],
    ["PATCH", PATCH],
    ["DELETE", DELETE],
  ])("%s : 405 avec Allow: GET", (_method, handler) => {
    const response = handler();
    expect(response.status).toBe(405);
    expect(response.headers.get("allow")).toBe("GET");
  });

  it("accessible sans cookie (exception exacte du proxy)", () => {
    expect(resolveProxyDecision({ pathname: "/api/ready", hasSessionCookie: false })).toEqual({ type: "next" });
  });
});
