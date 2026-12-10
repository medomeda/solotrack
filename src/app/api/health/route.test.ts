// Sonde « vivant » (ADR 010 §6) : 200 sans base, aucune information, jamais en cache, GET seulement, hors proxy.
import { describe, expect, it } from "vitest";

import { resolveProxyDecision } from "@/lib/auth-redirect";

import { DELETE, GET, PATCH, POST, PUT } from "./route";

describe("GET /api/health", () => {
  it("répond 200 {status: ok} sans cache", async () => {
    const response = GET();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ status: "ok" });
    expect(response.headers.get("cache-control")).toBe("no-store");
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
    expect(resolveProxyDecision({ pathname: "/api/health", hasSessionCookie: false })).toEqual({ type: "next" });
  });
});
