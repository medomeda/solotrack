// Parité de la règle d'éligibilité : fonction pure et expression SQL sur les 12 combinaisons (base blm_test).
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

import { contacts } from "@/db/schema";
import { db } from "@/lib/db";
import { exclusionReason, isEligible, resolveMarketingState } from "@/lib/marketing-eligibility";
import {
  countByMarketingState,
  eligibleCondition,
  exclusionReasonSql,
  marketingStateSql,
} from "@/server/services/marketing-eligibility";
import { cleanup, createTestWorkspace, insertTestContact, type TestWorkspace, uniqueSuffix } from "@/test/helpers";

let ws: TestWorkspace;
beforeEach(async () => {
  ws = await createTestWorkspace("elig");
});
afterEach(cleanup);

const STATUSES = ["unknown", "granted", "withdrawn"] as const;
const WITHDRAWN_AT = new Date("2026-06-01T00:00:00Z");

describe("parité fonction pure / SQL", () => {
  it("12 combinaisons : état, motif et éligibilité identiques", async () => {
    const expected = new Map<string, { state: string; reason: string | null; eligible: boolean }>();
    for (const status of STATUSES) {
      for (const isUnreachable of [false, true]) {
        for (const hasValidEmail of [true, false]) {
          const email = hasValidEmail ? `p-${uniqueSuffix()}@test.invalid` : `invalide-${uniqueSuffix()}`;
          const unreachableAt = isUnreachable ? new Date("2026-07-01T00:00:00Z") : null;
          const { id } = await insertTestContact(ws, { email });
          await db
            .update(contacts)
            .set({
              consentStatus: status,
              unreachableAt,
              ...(status === "granted" ? { consentAt: WITHDRAWN_AT, consentSource: "test" } : {}),
              ...(status === "withdrawn" ? { consentWithdrawnAt: WITHDRAWN_AT, consentWithdrawnReason: "link" } : {}),
            })
            .where(eq(contacts.id, id));
          const input = { consentStatus: status, unreachableAt, email };
          expected.set(id, {
            state: resolveMarketingState(input),
            reason: exclusionReason(input),
            eligible: isEligible(input),
          });
        }
      }
    }
    expect(expected.size).toBe(12);

    const rows = await db
      .select({
        id: contacts.id,
        state: marketingStateSql(),
        reason: exclusionReasonSql(),
      })
      .from(contacts)
      .where(eq(contacts.workspaceId, ws.workspaceId));
    const eligibleIds = new Set(
      (await db.select({ id: contacts.id }).from(contacts).where(eligibleCondition(ws.workspaceId))).map((r) => r.id),
    );
    expect(rows).toHaveLength(12);
    for (const row of rows) {
      const want = expected.get(row.id);
      expect(row.state).toBe(want?.state);
      expect(row.reason).toBe(want?.reason);
      expect(eligibleIds.has(row.id)).toBe(want?.eligible);
    }
    expect(eligibleIds.size).toBe(1); // granted, joignable, adresse valide
  });

  it("countByMarketingState : répartition réelle du workspace seulement", async () => {
    const other = await createTestWorkspace("elig-b");
    await insertTestContact(ws);
    await insertTestContact(ws);
    await insertTestContact(other);
    const overview = await countByMarketingState(ws.workspaceId);
    expect(overview).toEqual({ valid: 0, unknown: 2, unsubscribed: 0, unreachable: 0, total: 2 });
  });
});
