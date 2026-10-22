import { describe, expect, it } from "vitest";

import { assertTestDatabaseUrl, isAllowedTestDatabaseName } from "./db-guard";

describe("isAllowedTestDatabaseName", () => {
  it.each(["blm_test", "autre_test", "x_test"])("autorise %s", (name) => {
    expect(isAllowedTestDatabaseName(name)).toBe(true);
  });

  it.each(["blm_dev", "blm", "", "_test", "blm_test_dev", "test", "blm_testing", "BLM_TEST_x"])("refuse %j", (name) => {
    expect(isAllowedTestDatabaseName(name)).toBe(false);
  });
});

describe("assertTestDatabaseUrl", () => {
  it("accepte une URL vers blm_test", () => {
    const url = "postgresql://u:p@localhost:5432/blm_test";
    expect(assertTestDatabaseUrl(url)).toBe(url);
  });

  it("refuse une URL vers blm_dev sans la divulguer", () => {
    const url = "postgresql://u:secret-pw@localhost:5432/blm_dev";
    expect(() => assertTestDatabaseUrl(url)).toThrow(/base de test/);
    try {
      assertTestDatabaseUrl(url);
    } catch (e) {
      expect(String(e)).not.toContain("secret-pw");
      expect(String(e)).not.toContain("blm_dev");
    }
  });

  it("refuse une URL absente, vide ou invalide", () => {
    expect(() => assertTestDatabaseUrl(undefined)).toThrow();
    expect(() => assertTestDatabaseUrl("")).toThrow();
    expect(() => assertTestDatabaseUrl("pas une url")).toThrow();
  });

  it("refuse une URL sans nom de base", () => {
    expect(() => assertTestDatabaseUrl("postgresql://u:p@localhost:5432")).toThrow();
  });
});
