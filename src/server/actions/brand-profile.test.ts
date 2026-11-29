// Profil de marque : rôles, validation, logo (types vérifiés sur les octets, SVG refusé), route de lecture, isolation.
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { BRAND_LOGO_MAX_BYTES, type WorkspaceRole } from "@/db/constants";
import { brandProfiles } from "@/db/schema";
import { db } from "@/lib/db";
import { detectLogoMimeType } from "@/server/services/brand-profile";
import type { WorkspaceContext } from "@/server/services/workspace-context";
import { cleanup, createTestWorkspace, type TestWorkspace } from "@/test/helpers";

const { getWorkspaceContext, revalidatePath } = vi.hoisted(() => ({
  getWorkspaceContext: vi.fn<() => Promise<WorkspaceContext | null>>(),
  revalidatePath: vi.fn(),
}));
vi.mock("@/server/services/workspace-context", () => ({ getWorkspaceContext }));
vi.mock("next/cache", () => ({ revalidatePath }));

import { GET as GET_LOGO } from "@/app/api/brand/logo/route";

import {
  getBrandProfileAction,
  removeBrandLogoAction,
  updateBrandProfileAction,
  uploadBrandLogoAction,
} from "./brand-profile";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16]);
const WEBP = new Uint8Array([0x52, 0x49, 0x46, 0x46, 4, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
const SVG = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>');

function logoForm(bytes: Uint8Array<ArrayBuffer>, type = "image/png"): FormData {
  const form = new FormData();
  form.set("logo", new File([bytes], "logo", { type }));
  return form;
}

let a: TestWorkspace;
let b: TestWorkspace;

function actAs(ws: TestWorkspace | null, role: WorkspaceRole = "admin") {
  getWorkspaceContext.mockResolvedValue(ws ? ws.ctx(role) : null);
}

beforeEach(async () => {
  getWorkspaceContext.mockReset();
  revalidatePath.mockReset();
  a = await createTestWorkspace("brand-a");
  b = await createTestWorkspace("brand-b");
});
afterEach(cleanup);

describe("detectLogoMimeType", () => {
  it("reconnaît PNG, JPEG, WebP ; refuse SVG et le reste", () => {
    expect(detectLogoMimeType(PNG)).toBe("image/png");
    expect(detectLogoMimeType(JPEG)).toBe("image/jpeg");
    expect(detectLogoMimeType(WEBP)).toBe("image/webp");
    expect(detectLogoMimeType(SVG)).toBeNull();
    expect(detectLogoMimeType(new Uint8Array())).toBeNull();
  });
});

describe("profil de marque", () => {
  it("sans profil : nom du workspace et teinte par défaut ; lecture pour tous les rôles", async () => {
    for (const role of ["admin", "editor", "viewer"] as const) {
      actAs(a, role);
      const result = await getBrandProfileAction();
      expect(result).toMatchObject({ success: true, data: { color: "bleu", logoUrl: null, isConfigured: false } });
      expect(result.success && result.data.displayName).toMatch(/Test brand-a/);
    }
  });

  it("éditeur et lecture seule : modification refusée", async () => {
    for (const role of ["editor", "viewer"] as const) {
      actAs(a, role);
      expect(await updateBrandProfileAction({ displayName: "BLM", color: "prune" })).toMatchObject({
        code: "FORBIDDEN",
      });
      expect(await uploadBrandLogoAction(logoForm(PNG))).toMatchObject({ code: "FORBIDDEN" });
      expect(await removeBrandLogoAction()).toMatchObject({ code: "FORBIDDEN" });
    }
    expect(await db.select().from(brandProfiles).where(eq(brandProfiles.workspaceId, a.workspaceId))).toHaveLength(0);
  });

  it("admin : nom et couleur enregistrés ; couleur hors palette ou hexadécimale refusée", async () => {
    actAs(a, "admin");
    expect(await updateBrandProfileAction({ displayName: "  BLM Consulting ", color: "prune" })).toMatchObject({
      success: true,
      data: { displayName: "BLM Consulting", color: "prune", isConfigured: true },
    });
    expect(await updateBrandProfileAction({ displayName: "BLM", color: "#ff0000" })).toMatchObject({
      code: "VALIDATION",
    });
    expect(await updateBrandProfileAction({ displayName: "", color: "bleu" })).toMatchObject({ code: "VALIDATION" });
    expect(await updateBrandProfileAction({ displayName: "x".repeat(81), color: "bleu" })).toMatchObject({
      code: "VALIDATION",
    });
    expect(revalidatePath).toHaveBeenCalled();
  });

  it("logo : PNG accepté (type relu sur les octets), SVG et fichier trop lourd refusés, suppression", async () => {
    actAs(a, "admin");
    const uploaded = await uploadBrandLogoAction(logoForm(PNG, "image/jpeg"));
    expect(uploaded).toMatchObject({
      success: true,
      data: { logoUrl: expect.stringMatching(/^\/api\/brand\/logo\?v=\d+$/) },
    });
    const [row] = await db.select().from(brandProfiles).where(eq(brandProfiles.workspaceId, a.workspaceId));
    expect(row?.logoMimeType).toBe("image/png");

    expect(await uploadBrandLogoAction(logoForm(SVG, "image/png"))).toMatchObject({ code: "VALIDATION" });
    expect(await uploadBrandLogoAction(logoForm(new Uint8Array(BRAND_LOGO_MAX_BYTES + 1)))).toMatchObject({
      code: "VALIDATION",
    });
    expect(await uploadBrandLogoAction({ logo: "pas un fichier" })).toMatchObject({ code: "VALIDATION" });
    expect(await uploadBrandLogoAction(new FormData())).toMatchObject({ code: "VALIDATION" });

    const response = await GET_LOGO();
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("image/png");
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(new Uint8Array(await response.arrayBuffer())).toEqual(PNG);

    expect(await removeBrandLogoAction()).toMatchObject({ success: true, data: { logoUrl: null } });
    expect((await GET_LOGO()).status).toBe(404);
  });

  it("isolation : le logo et le profil de A ne sont pas lisibles depuis B ; route du logo sans session : 401", async () => {
    actAs(a, "admin");
    await updateBrandProfileAction({ displayName: "Marque A", color: "olive" });
    await uploadBrandLogoAction(logoForm(PNG));
    actAs(b, "admin");
    expect(await getBrandProfileAction()).toMatchObject({
      success: true,
      data: { isConfigured: false, logoUrl: null },
    });
    expect((await GET_LOGO()).status).toBe(404);
    actAs(null);
    expect((await GET_LOGO()).status).toBe(401);
  });
});
