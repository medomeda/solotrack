// getAttributionStatsAction : session, validation de la période, lecture pour tous les rôles, isolation par le contexte.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace } from "@/test/helpers";

const { getWorkspaceContext, revalidatePath } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath }));

import { getAttributionStatsAction } from "./attribution";

let a: TestWorkspace;
let b: TestWorkspace;

function actAs(ws: TestWorkspace | null, role: WorkspaceRole = "admin") {
  getWorkspaceContext.mockResolvedValue(ws ? ws.ctx(role) : null);
}

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  revalidatePath.mockReset();
  a = await createTestWorkspace("att-act-a");
  b = await createTestWorkspace("att-act-b");
  await insertTestContact(a, { values: { acquisitionChannel: "facebook" } });
  await insertTestContact(b, { values: { acquisitionChannel: "tiktok" } });
});
afterEach(cleanup);

describe("getAttributionStatsAction", () => {
  it("non authentifié : UNAUTHORIZED", async () => {
    actAs(null);
    expect(await getAttributionStatsAction({})).toMatchObject({ success: false, code: "UNAUTHORIZED" });
  });

  it.each(["viewer", "editor", "admin"] as const)(
    "%s : lecture autorisée, période par défaut sans entrée",
    async (role) => {
      actAs(a, role);
      const result = await getAttributionStatsAction(undefined);
      expect(result).toMatchObject({ success: true, data: { period: { kind: "30j" } } });
      expect(result.success && result.data.stats.rows.map((row) => row.channel)).toEqual(["facebook"]);
      expect(revalidatePath).not.toHaveBeenCalled();
    },
  );

  it("isolation : le contexte de session décide du workspace, jamais l'entrée", async () => {
    actAs(b, "viewer");
    const result = await getAttributionStatsAction({ periode: "7j", workspaceId: a.workspaceId });
    // clé inconnue refusée (objet strict)
    expect(result).toMatchObject({ success: false, code: "VALIDATION" });
    const ok = await getAttributionStatsAction({ periode: "7j" });
    expect(ok.success && ok.data.stats.rows.map((row) => row.channel)).toEqual(["tiktok"]);
  });

  it("valide la période : valeur inconnue, date illisible, type incorrect", async () => {
    actAs(a);
    for (const input of [{ periode: "1an" }, { periode: "perso", du: "demain" }, { periode: 7 }, "texte"]) {
      expect(await getAttributionStatsAction(input), JSON.stringify(input)).toMatchObject({ code: "VALIDATION" });
    }
  });

  it("période personnalisée et « tout »", async () => {
    actAs(a);
    const custom = await getAttributionStatsAction({ periode: "perso", du: "2020-01-01", au: "2020-01-31" });
    expect(custom).toMatchObject({
      success: true,
      data: { period: { kind: "perso", from: "2020-01-01" }, stats: { rows: [] } },
    });
    const all = await getAttributionStatsAction({ periode: "tout" });
    expect(all).toMatchObject({ success: true, data: { period: { kind: "tout" } } });
    expect(all.success && all.data.stats.total.newContacts).toBe(1);
  });
});
