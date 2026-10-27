import { describe, expect, it, vi } from "vitest";

import { reportTotal } from "@/lib/contact-import-file";
import { type ImportRunnerDeps, runContactImport } from "@/lib/contact-import-runner";
import { fail, ok } from "@/lib/result";
import type { ImportRowInput } from "@/server/schemas/contact-import";

const SOURCE = { sourceId: "7f4c1a9e-0000-4000-8000-000000000001", sourceName: "Import manuel" };

function makeRows(count: number): ImportRowInput[] {
  return Array.from({ length: count }, (_, i) => ({ line: i + 2, email: `u${i}@exemple.fr` }));
}

/** Faux serveur : chaque ligne est créée, sauf toutes les 10 (doublon). */
function makeDeps(overrides: Partial<ImportRunnerDeps> = {}): ImportRunnerDeps {
  return {
    startImport: vi.fn(async () => ok(SOURCE)),
    importBatch: vi.fn(async ({ rows }: { rows: ImportRowInput[] }) => {
      const duplicates = rows.filter((row) => row.line % 10 === 0).length;
      return ok({ created: rows.length - duplicates, duplicates, errors: [] });
    }),
    ...overrides,
  };
}

describe("runContactImport", () => {
  it("envoie 5000 lignes en 10 lots séquentiels et respecte l'invariant", async () => {
    let running = 0;
    let maxRunning = 0;
    const deps = makeDeps({
      importBatch: vi.fn(async ({ rows }: { rows: ImportRowInput[] }) => {
        running++;
        maxRunning = Math.max(maxRunning, running);
        await Promise.resolve();
        running--;
        return ok({ created: rows.length, duplicates: 0, errors: [] });
      }),
    });
    const progress: number[] = [];
    const outcome = await runContactImport({
      fileName: "contacts.csv",
      rows: makeRows(5000),
      deps,
      onProgress: (p) => progress.push(p.completedBatches),
    });
    expect(outcome.status).toBe("completed");
    expect(outcome.totalBatches).toBe(10);
    expect(maxRunning).toBe(1);
    expect(progress).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(reportTotal(outcome.report)).toBe(5000);
    expect(deps.startImport).toHaveBeenCalledTimes(1);
  });

  it("ne contacte pas le serveur quand il n'y a aucune ligne valide", async () => {
    const deps = makeDeps();
    const outcome = await runContactImport({ fileName: "a.csv", rows: [], deps });
    expect(outcome.status).toBe("completed");
    expect(deps.startImport).not.toHaveBeenCalled();
  });

  it("signale NO_STAGE sans envoyer de lot", async () => {
    const deps = makeDeps({ startImport: vi.fn(async () => fail("NO_STAGE")) });
    const outcome = await runContactImport({ fileName: "a.csv", rows: makeRows(3), deps });
    expect(outcome.status).toBe("failed");
    expect(outcome.failure?.code).toBe("NO_STAGE");
    expect(outcome.failure?.message).toContain("Créez d'abord une étape");
    expect(deps.importBatch).not.toHaveBeenCalled();
  });

  it("signale FORBIDDEN", async () => {
    const deps = makeDeps({ startImport: vi.fn(async () => fail("FORBIDDEN")) });
    const outcome = await runContactImport({ fileName: "a.csv", rows: makeRows(3), deps });
    expect(outcome.failure?.code).toBe("FORBIDDEN");
  });

  it("conserve les lots traités après une coupure réseau, puis reprend au bon lot", async () => {
    let calls = 0;
    const importBatch = vi.fn(async ({ rows }: { rows: ImportRowInput[] }) => {
      calls++;
      if (calls === 3) throw new TypeError("Failed to fetch");
      return ok({ created: rows.length, duplicates: 0, errors: [] });
    });
    const deps = makeDeps({ importBatch });
    const first = await runContactImport({ fileName: "a.csv", rows: makeRows(1500), deps });
    expect(first.status).toBe("failed");
    expect(first.failure?.code).toBe("NETWORK");
    expect(first.completedBatches).toBe(2);
    expect(first.report.created).toBe(1000);

    const second = await runContactImport({
      fileName: "a.csv",
      rows: makeRows(1500),
      deps,
      resume: { sourceId: first.sourceId ?? "", completedBatches: first.completedBatches, report: first.report },
    });
    expect(second.status).toBe("completed");
    expect(second.report.created).toBe(1500);
    expect(deps.startImport).toHaveBeenCalledTimes(1);
  });

  it("s'arrête sur un échec renvoyé par le serveur en gardant le rapport partiel", async () => {
    let calls = 0;
    const deps = makeDeps({
      importBatch: vi.fn(async ({ rows }: { rows: ImportRowInput[] }) => {
        calls++;
        return calls === 2 ? fail("INTERNAL") : ok({ created: rows.length, duplicates: 0, errors: [] });
      }),
    });
    const outcome = await runContactImport({ fileName: "a.csv", rows: makeRows(1200), deps });
    expect(outcome.status).toBe("failed");
    expect(outcome.completedBatches).toBe(1);
    expect(outcome.report.created).toBe(500);
  });
});
