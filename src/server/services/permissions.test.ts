import { describe, expect, it } from "vitest";

import { WORKSPACE_ROLES, type WorkspaceRole } from "@/lib/auth-permissions";

import { can, type WorkspaceAction } from "./permissions";

const MATRIX: ReadonlyArray<readonly [WorkspaceRole, WorkspaceAction, boolean]> = [
  ["admin", "read", true],
  ["admin", "write", true],
  ["admin", "delete", true],
  ["admin", "configure", true],
  ["editor", "read", true],
  ["editor", "write", true],
  ["editor", "delete", false],
  ["editor", "configure", false],
  ["viewer", "read", true],
  ["viewer", "write", false],
  ["viewer", "delete", false],
  ["viewer", "configure", false],
];

describe("can : matrice rôle × action", () => {
  it.each(MATRIX)("%s / %s => %s", (role, action, expected) => {
    expect(can(role, action)).toBe(expected);
  });

  it("couvre les trois rôles et les quatre actions", () => {
    expect(new Set(MATRIX.map(([role]) => role))).toEqual(new Set(WORKSPACE_ROLES));
    expect(new Set(MATRIX.map(([, action]) => action)).size).toBe(4);
    expect(MATRIX).toHaveLength(WORKSPACE_ROLES.length * 4);
  });

  it("fail secure : un rôle inconnu n'a aucun droit", () => {
    const unknownRole = "owner" as unknown as WorkspaceRole;
    expect(can(unknownRole, "read")).toBe(false);
    expect(can(unknownRole, "write")).toBe(false);
    expect(can(unknownRole, "delete")).toBe(false);
    expect(can(unknownRole, "configure")).toBe(false);
  });
});
