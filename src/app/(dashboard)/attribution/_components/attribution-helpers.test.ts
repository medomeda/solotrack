import { describe, expect, it } from "vitest";

import type { AttributionCounts, AttributionRow } from "@/server/services/attribution";

import {
  barWidth,
  channelContactsHref,
  conversionRate,
  formatConversion,
  isEmptyStats,
  maxNewContacts,
  orderRows,
} from "./attribution-helpers";

const zero: AttributionCounts = { visits: 0, starts: 0, completions: 0, captures: 0, newContacts: 0, clients: 0 };
const row = (channel: AttributionRow["channel"], newContacts: number, clients = 0): AttributionRow => ({
  ...zero,
  channel,
  newContacts,
  clients,
});

describe("conversion", () => {
  it("clients / nouveaux contacts, « — » si aucun nouveau contact", () => {
    expect(conversionRate(1, 4)).toBe(25);
    expect(conversionRate(0, 0)).toBeNull();
    expect(formatConversion(0, 0)).toBe("—");
    expect(formatConversion(1, 0)).toBe("—");
  });

  it("format français, une décimale au plus, jamais « 0 % » pour une conversion non nulle", () => {
    expect(formatConversion(1, 8)).toBe("12,5 %");
    expect(formatConversion(1, 4)).toBe("25 %");
    expect(formatConversion(0, 10)).toBe("0 %");
    expect(formatConversion(1, 5000)).toBe("< 0,1 %");
    expect(formatConversion(2, 3)).toBe("66,7 %");
  });
});

describe("barres", () => {
  it("proportionnelles au maximum, minimum 2 % si non nul", () => {
    expect(barWidth(0, 10)).toBe(0);
    expect(barWidth(5, 10)).toBe(50);
    expect(barWidth(1, 1000)).toBe(2);
    expect(barWidth(3, 0)).toBe(0);
    expect(maxNewContacts([])).toBe(1);
    expect(maxNewContacts([row("email", 7), row("direct", 3)])).toBe(7);
  });
});

describe("orderRows", () => {
  it("nouveaux contacts décroissants, « Non attribué » en dernier même s'il est le plus gros", () => {
    const ordered = orderRows([row(null, 50), row("email", 2), row("facebook", 9), row("direct", 2)]);
    expect(ordered.map((entry) => entry.channel)).toEqual(["facebook", "email", "direct", null]);
  });

  it("ne modifie pas le tableau reçu", () => {
    const rows = [row("email", 1), row("facebook", 2)];
    orderRows(rows);
    expect(rows[0]?.channel).toBe("email");
  });
});

describe("état vide et lien", () => {
  it("vide seulement si tous les compteurs sont nuls", () => {
    expect(isEmptyStats(zero)).toBe(true);
    expect(isEmptyStats({ ...zero, visits: 1 })).toBe(false);
    expect(isEmptyStats({ ...zero, clients: 1 })).toBe(false);
  });

  it("lien vers la Liste : code du canal ou none, plus la période", () => {
    expect(channelContactsHref("instagram", "2026-11-01", "2026-11-30")).toBe(
      "/contacts?channel=instagram&from=2026-11-01&to=2026-11-30",
    );
    expect(channelContactsHref(null, "2026-11-01", "2026-11-30")).toBe(
      "/contacts?channel=none&from=2026-11-01&to=2026-11-30",
    );
  });
});
