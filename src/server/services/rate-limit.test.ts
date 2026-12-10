// Limitation de débit en base : fenêtre fixe partagée, empreinte HMAC de l'IP, IP derrière un proxy de confiance.
import { eq, inArray } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";

import { publicRateLimits } from "@/db/schema";
import { db } from "@/lib/db";
import { clientIp, consumeRateLimit, hashIp } from "@/server/services/rate-limit";
import { uniqueSuffix } from "@/test/helpers";

const keys: string[] = [];
const newKey = () => {
  const key = `test:${uniqueSuffix()}`;
  keys.push(key);
  return key;
};
const previousTrustProxy = process.env.TRUST_PROXY;

afterEach(async () => {
  process.env.TRUST_PROXY = previousTrustProxy;
  if (keys.length > 0) await db.delete(publicRateLimits).where(inArray(publicRateLimits.key, keys));
});

describe("consumeRateLimit", () => {
  it("autorise jusqu'au plafond puis refuse", async () => {
    const key = newKey();
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await consumeRateLimit(key, 3));
    expect(results).toEqual([true, true, true, false]);
  });

  it("fenêtre expirée : le compteur repart à 1", async () => {
    const key = newKey();
    await consumeRateLimit(key, 1);
    expect(await consumeRateLimit(key, 1)).toBe(false);
    await db
      .update(publicRateLimits)
      .set({ windowStartedAt: new Date(Date.now() - 60 * 60 * 1000) })
      .where(eq(publicRateLimits.key, key));
    expect(await consumeRateLimit(key, 1)).toBe(true);
    const [row] = await db.select().from(publicRateLimits).where(eq(publicRateLimits.key, key));
    expect(row?.hits).toBe(1);
  });

  it("appels simultanés : comptage exact (une seule requête atomique)", async () => {
    const key = newKey();
    const results = await Promise.all(Array.from({ length: 10 }, () => consumeRateLimit(key, 5)));
    expect(results.filter(Boolean)).toHaveLength(5);
  });
});

describe("empreinte et IP", () => {
  it("HMAC stable, jamais l'IP en clair", () => {
    expect(hashIp("203.0.113.1")).toBe(hashIp("203.0.113.1"));
    expect(hashIp("203.0.113.1")).not.toBe(hashIp("203.0.113.2"));
    expect(hashIp("203.0.113.1")).not.toContain("203");
  });

  it("x-forwarded-for lu seulement avec TRUST_PROXY=1", () => {
    const headers = new Headers({ "x-forwarded-for": "203.0.113.9" });
    process.env.TRUST_PROXY = "";
    expect(clientIp(headers)).toBe("local");
    delete process.env.TRUST_PROXY;
    expect(clientIp(headers)).toBe("local");
    process.env.TRUST_PROXY = "1";
    expect(clientIp(headers)).toBe("203.0.113.9");
  });

  it("derrière Traefik : le DERNIER élément (ajouté par le proxy) l'emporte sur ceux fournis par le client (ADR 010 §6)", () => {
    process.env.TRUST_PROXY = "1";
    // Le client envoie « X-Forwarded-For: 1.2.3.4 » ; Traefik ajoute l'IP réelle à la fin.
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, 198.51.100.7" }))).toBe("198.51.100.7");
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4,  198.51.100.7  " }))).toBe("198.51.100.7");
  });

  it("en-tête absent ou vide : « local » même avec TRUST_PROXY=1", () => {
    process.env.TRUST_PROXY = "1";
    expect(clientIp(new Headers())).toBe("local");
    expect(clientIp(new Headers({ "x-forwarded-for": "" }))).toBe("local");
    expect(clientIp(new Headers({ "x-forwarded-for": "1.2.3.4, " }))).toBe("local");
  });
});
