import { describe, expect, it } from "vitest";

import {
  contactListHref,
  contactsLabel,
  describeBucket,
  describeTrend,
  formatBucketLabel,
  formatPeriodRange,
  percentOf,
} from "./dashboard-helpers";

describe("dashboard-helpers", () => {
  it("percentOf : arrondi, jamais « 0 % » pour une part non nulle, 0 si total nul", () => {
    expect(percentOf(1, 3)).toBe(33);
    expect(percentOf(1, 1000)).toBe(1);
    expect(percentOf(0, 10)).toBe(0);
    expect(percentOf(5, 0)).toBe(0);
  });

  it("describeTrend : évolution en pourcentage par rapport à la période précédente", () => {
    expect(describeTrend(15, 10)).toBe("+50 % par rapport à la période précédente (10)");
    expect(describeTrend(5, 10)).toBe("−50 % par rapport à la période précédente (10)");
    expect(describeTrend(10, 10)).toBe("autant que sur la période précédente (10)");
    expect(describeTrend(3, 0)).toBe("aucun sur la période précédente");
    expect(describeTrend(0, 0)).toBe("aucun sur la période précédente non plus");
  });

  it("contactsLabel : singulier et pluriel", () => {
    expect(contactsLabel(1)).toBe("1 contact");
    expect(contactsLabel(2)).toBe("2 contacts");
  });

  it("formatPeriodRange et libellés de barres", () => {
    expect(formatPeriodRange("2026-10-30", "2026-11-28")).toBe("du 30 octobre 2026 au 28 novembre 2026");
    expect(formatPeriodRange("2026-11-28", "2026-11-28")).toBe("le 28 novembre 2026");
    expect(formatBucketLabel({ start: "2026-11-03" }, "day")).toBe("3 nov.");
    expect(formatBucketLabel({ start: "2026-11-01" }, "month")).toBe("nov. 2026");
    expect(formatBucketLabel({ start: "2025-01-01" }, "year")).toBe("2025");
    expect(formatBucketLabel({ start: "2026-11-01" }, "day")).toBe("1er nov.");
    expect(describeBucket({ start: "2026-11-01", end: "2026-11-07", count: 3 })).toBe(
      "du 1er novembre 2026 au 7 novembre 2026 : 3 contacts",
    );
  });

  it("contactListHref : paramètres vides ignorés", () => {
    expect(contactListHref({ tag: "none" })).toBe("/contacts?tag=none");
    expect(contactListHref({ source: "abc", from: "2026-11-01", to: "2026-11-10" })).toBe(
      "/contacts?source=abc&from=2026-11-01&to=2026-11-10",
    );
    expect(contactListHref({ stage: "x", from: undefined })).toBe("/contacts?stage=x");
    expect(contactListHref({})).toBe("/contacts");
  });
});
