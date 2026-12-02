// Actions de statistiques d'e-mails : session, validation, lecture pour tous les rôles, isolation par le contexte.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { WorkspaceRole } from "@/db/constants";
import { emailMessages } from "@/db/schema";
import { db } from "@/lib/db";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { createReadyCampaign, insertGrantedContacts, setupSender } from "@/test/email-fixtures";
import { cleanup, createTestWorkspace, type TestWorkspace } from "@/test/helpers";

const { getWorkspaceContext } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { getCampaignEngagementAction, getEmailOverviewStatsAction } from "./email-stats";

let a: TestWorkspace;
let b: TestWorkspace;
let campaignB: string;
const actAs = (ws: TestWorkspace | null, role: WorkspaceRole = "admin") =>
  getWorkspaceContext.mockResolvedValue(ws ? ws.ctx(role) : null);

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  a = await createTestWorkspace("stat-act-a");
  b = await createTestWorkspace("stat-act-b");
  await setupSender(b);
  const [contactId] = await insertGrantedContacts(b, 1);
  campaignB = await createReadyCampaign(b);
  await db.insert(emailMessages).values({
    workspaceId: b.workspaceId,
    campaignId: campaignB,
    contactId: contactId as string,
    status: "delivered",
    dedupeKey: `campaign:${campaignB}:${contactId}`,
    transport: "resend",
    sentAt: new Date(Date.now() - 3_600_000),
    deliveredAt: new Date(Date.now() - 3_600_000),
  });
});
afterEach(cleanup);

describe("actions de statistiques d'e-mails", () => {
  it("sans session : UNAUTHORIZED ; entrée invalide : VALIDATION", async () => {
    actAs(null);
    expect(await getEmailOverviewStatsAction({})).toMatchObject({ success: false, code: "UNAUTHORIZED" });
    expect(await getCampaignEngagementAction({ campaignId: campaignB })).toMatchObject({ code: "UNAUTHORIZED" });
    actAs(a);
    expect(await getCampaignEngagementAction({ campaignId: "pas-un-uuid" })).toMatchObject({ code: "VALIDATION" });
    expect(await getCampaignEngagementAction(undefined)).toMatchObject({ code: "VALIDATION" });
    expect(await getEmailOverviewStatsAction({ periode: "x".repeat(50) })).toMatchObject({ code: "VALIDATION" });
  });

  it("isolation : le workspace A ne voit ni les chiffres ni la Campagne de B (NOT_FOUND) ; un workspaceId glissé est ignoré", async () => {
    actAs(a);
    const overview = await getEmailOverviewStatsAction({ periode: "12m", workspaceId: b.workspaceId });
    expect(overview.success && overview.data.totals.sent).toBe(0);
    expect(await getCampaignEngagementAction({ campaignId: campaignB })).toMatchObject({
      success: false,
      code: "NOT_FOUND",
    });
    actAs(b);
    const own = await getEmailOverviewStatsAction({ periode: "12m" });
    expect(own.success && own.data.totals.sent).toBe(1);
  });

  it.each(["viewer", "editor", "admin"] as const)("rôle %s : lecture autorisée", async (role) => {
    actAs(b, role);
    expect(await getEmailOverviewStatsAction({ periode: "12m" })).toMatchObject({ success: true });
    expect(await getCampaignEngagementAction({ campaignId: campaignB })).toMatchObject({ success: true });
  });
});
