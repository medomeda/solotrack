// Horloge des Séquences : `dueAtSql` évaluée PAR LA BASE (une seule règle, ADR 009 §3), contrôlée en heure de Paris.
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import { db } from "@/lib/db";
import { dueAtSql } from "@/server/services/sequence-clock";
import { expectedDue } from "@/test/sequence-fixtures";

async function due(anchor: Date, days: number, hour: number): Promise<Date> {
  const result = await db.execute<{ due: string }>(
    sql`select (${dueAtSql(sql`${anchor.toISOString()}::timestamptz`, sql`${days}::int`, sql`${hour}::int`)})::text as due`,
  );
  return new Date(result.rows[0]?.due ?? "");
}

const PARIS = new Intl.DateTimeFormat("fr-FR", {
  timeZone: "Europe/Paris",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
});
const paris = (date: Date) => PARIS.format(date);

/** Dernier dimanche d'un mois (UTC midi) de l'année PROCHAINE : jamais de date en dur. */
function lastSunday(month: number): Date {
  const year = new Date().getUTCFullYear() + 1;
  const last = new Date(Date.UTC(year, month + 1, 0, 12));
  last.setUTCDate(last.getUTCDate() - last.getUTCDay());
  return last;
}
/** Instant UTC correspondant à `hour:minute` heure de Paris le jour (UTC midi) donné. */
function parisTime(day: Date, hour: number, minute = 0): Date {
  for (const offset of [1, 2]) {
    const candidate = new Date(
      Date.UTC(day.getUTCFullYear(), day.getUTCMonth(), day.getUTCDate(), hour - offset, minute),
    );
    if (paris(candidate).endsWith(`${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`)) {
      return candidate;
    }
  }
  throw new Error("heure introuvable");
}

describe("dueAtSql", () => {
  const anchor = new Date(Date.now() + 30 * 86_400_000);

  it("délai 0 : échéance = point de départ (immédiatement)", async () => {
    expect((await due(anchor, 0, 9)).getTime()).toBe(anchor.getTime());
  });

  it("1, 2 et 5 jours : jour de Paris + N, à 9 h de Paris", async () => {
    for (const days of [1, 2, 5]) {
      const result = await due(anchor, days, 9);
      expect(result.getTime()).toBe(expectedDue(anchor, days, 9).getTime());
      expect(paris(result)).toMatch(/09:00$/);
    }
  });

  it("inscription à 23 h 30 de Paris : J+1 = le lendemain calendaire de Paris, pas 24 h plus tard", async () => {
    const lateEvening = parisTime(new Date(Date.now() + 40 * 86_400_000), 23, 30);
    const result = await due(lateEvening, 1, 9);
    expect(result.getTime() - lateEvening.getTime()).toBe(9.5 * 3_600_000);
  });

  it("passage à l'heure d'été (dernier dimanche de mars) : 9 h de Paris des deux côtés", async () => {
    const sunday = lastSunday(2);
    const saturday = parisTime(new Date(sunday.getTime() - 86_400_000), 10);
    const sundayDue = await due(saturday, 1, 9);
    const mondayDue = await due(saturday, 2, 9);
    expect(paris(sundayDue)).toMatch(/09:00$/);
    expect(paris(mondayDue)).toMatch(/09:00$/);
    // La nuit a perdu une heure : 23 h entre samedi 10 h et dimanche 9 h
    expect(sundayDue.getTime() - saturday.getTime()).toBe(22 * 3_600_000);
    expect(mondayDue.getTime() - sundayDue.getTime()).toBe(24 * 3_600_000);
  });

  it("passage à l'heure d'hiver (dernier dimanche d'octobre) : 9 h de Paris, nuit de 25 h", async () => {
    const sunday = lastSunday(9);
    const saturday = parisTime(new Date(sunday.getTime() - 86_400_000), 10);
    const sundayDue = await due(saturday, 1, 9);
    expect(paris(sundayDue)).toMatch(/09:00$/);
    expect(sundayDue.getTime() - saturday.getTime()).toBe(24 * 3_600_000);
  });

  it("heures limites 6 h et 21 h", async () => {
    expect(paris(await due(anchor, 3, 6))).toMatch(/06:00$/);
    expect(paris(await due(anchor, 3, 21))).toMatch(/21:00$/);
  });
});
