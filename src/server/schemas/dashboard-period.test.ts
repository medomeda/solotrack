import { describe, expect, it } from "vitest";

import {
  addDays,
  buildDashboardTimeline,
  isValidIsoDate,
  parseDashboardPeriod,
  serializeDashboardPeriod,
  todayInParis,
} from "./dashboard-period";

const TODAY = "2026-11-28";

describe("parseDashboardPeriod", () => {
  it("par défaut : 30 jours se terminant aujourd'hui, période précédente juste avant", () => {
    expect(parseDashboardPeriod({}, TODAY)).toEqual({
      kind: "30j",
      from: "2026-10-30",
      to: TODAY,
      previousFrom: "2026-09-30",
      previousTo: "2026-10-29",
      hasPrevious: true,
      days: 30,
      granularity: "day",
    });
  });

  it("préréglages : durée et pas du graphique", () => {
    expect(parseDashboardPeriod({ periode: "7j" }, TODAY)).toMatchObject({
      from: "2026-11-22",
      days: 7,
      granularity: "day",
    });
    expect(parseDashboardPeriod({ periode: "perso", du: "2026-09-01", au: "2026-11-28" }, TODAY).granularity).toBe(
      "week",
    );
    expect(parseDashboardPeriod({ periode: "12m" }, TODAY)).toMatchObject({ days: 365, granularity: "month" });
  });

  it("personnalisée : bornes incluses, fin future ramenée à aujourd'hui", () => {
    expect(parseDashboardPeriod({ periode: "perso", du: "2026-11-01", au: "2026-11-10" }, TODAY)).toMatchObject({
      kind: "perso",
      from: "2026-11-01",
      to: "2026-11-10",
      days: 10,
      previousFrom: "2026-10-22",
      previousTo: "2026-10-31",
    });
    expect(parseDashboardPeriod({ periode: "perso", du: "2026-11-20", au: "2027-01-01" }, TODAY).to).toBe(TODAY);
    expect(parseDashboardPeriod({ periode: "perso", du: TODAY, au: TODAY }, TODAY).days).toBe(1);
  });

  it("tout : depuis le premier contact, sans période précédente ; base vide = aujourd'hui seulement", () => {
    expect(parseDashboardPeriod({ periode: "tout" }, TODAY, "2025-03-14")).toMatchObject({
      kind: "tout",
      from: "2025-03-14",
      to: TODAY,
      hasPrevious: false,
      granularity: "month",
    });
    expect(parseDashboardPeriod({ periode: "tout" }, TODAY, "2019-06-01").granularity).toBe("year");
    expect(parseDashboardPeriod({ periode: "tout" }, TODAY, null)).toMatchObject({ from: TODAY, days: 1 });
    expect(parseDashboardPeriod({ periode: "tout" }, TODAY, "2030-01-01").from).toBe(TODAY);
  });

  it("valeurs illisibles : retour aux 30 jours", () => {
    for (const params of [
      { periode: "1an" },
      { periode: "perso" },
      { periode: "perso", du: "2026-11-10", au: "2026-11-01" },
      { periode: "perso", du: "2026-02-30", au: "2026-03-01" },
      { periode: "perso", du: "2020-01-01", au: TODAY },
      { periode: "90j" },
      { periode: ["7j", "90j"] },
    ]) {
      const period = parseDashboardPeriod(params, TODAY);
      expect(period.kind === "30j" || (Array.isArray(params.periode) && period.kind === "7j")).toBe(true);
    }
  });
});

describe("outils de date", () => {
  it("addDays traverse les mois, années et changements d'heure", () => {
    expect(addDays("2026-03-28", 2)).toBe("2026-03-30");
    expect(addDays("2026-01-01", -1)).toBe("2025-12-31");
  });

  it("isValidIsoDate refuse les dates inexistantes", () => {
    expect(isValidIsoDate("2028-02-29")).toBe(true);
    expect(isValidIsoDate("2026-02-29")).toBe(false);
    expect(isValidIsoDate("28/11/2026")).toBe(false);
  });

  it("todayInParis : jour civil de Paris, même quand il est encore la veille en UTC", () => {
    expect(todayInParis(new Date("2026-11-27T23:30:00.000Z"))).toBe("2026-11-28");
  });
});

describe("serializeDashboardPeriod", () => {
  it("la période par défaut n'écrit rien ; personnalisée écrit ses bornes", () => {
    expect(serializeDashboardPeriod({ kind: "30j", from: "x", to: "y" }).toString()).toBe("");
    expect(serializeDashboardPeriod({ kind: "7j", from: "x", to: "y" }).toString()).toBe("periode=7j");
    expect(serializeDashboardPeriod({ kind: "tout", from: "x", to: "y" }).toString()).toBe("periode=tout");
    expect(serializeDashboardPeriod({ kind: "perso", from: "2026-11-01", to: "2026-11-10" }).toString()).toBe(
      "periode=perso&du=2026-11-01&au=2026-11-10",
    );
  });
});

describe("buildDashboardTimeline", () => {
  const counts = new Map([
    ["2026-11-01", 2],
    ["2026-11-03", 1],
    ["2026-11-10", 4],
  ]);

  it("par jour : une barre par jour, zéro pour les jours vides", () => {
    const buckets = buildDashboardTimeline({ from: "2026-11-01", to: "2026-11-03", granularity: "day" }, counts);
    expect(buckets.map((b) => b.count)).toEqual([2, 0, 1]);
  });

  it("par semaine : tranches de 7 jours depuis le début, dernière partielle", () => {
    const buckets = buildDashboardTimeline({ from: "2026-11-01", to: "2026-11-10", granularity: "week" }, counts);
    expect(buckets).toEqual([
      { start: "2026-11-01", end: "2026-11-07", count: 3 },
      { start: "2026-11-08", end: "2026-11-10", count: 4 },
    ]);
  });

  it("par année : années civiles, première et dernière partielles", () => {
    const buckets = buildDashboardTimeline({ from: "2024-06-15", to: "2026-11-28", granularity: "year" }, counts);
    expect(buckets.map((b) => [b.start, b.end, b.count])).toEqual([
      ["2024-06-15", "2024-12-31", 0],
      ["2025-01-01", "2025-12-31", 0],
      ["2026-01-01", "2026-11-28", 7],
    ]);
  });

  it("par mois : mois civils, premier et dernier partiels", () => {
    const buckets = buildDashboardTimeline({ from: "2026-10-15", to: "2026-12-02", granularity: "month" }, counts);
    expect(buckets.map((b) => [b.start, b.end, b.count])).toEqual([
      ["2026-10-15", "2026-10-31", 0],
      ["2026-11-01", "2026-11-30", 7],
      ["2026-12-01", "2026-12-02", 0],
    ]);
  });
});
