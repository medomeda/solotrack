import type { WorkspaceRole } from "@/lib/auth-permissions";

/**
 * Droits par rôle sur les données métier (spec Phase 1 §6, décision du 22/10/2026) :
 * viewer = lecture seule ; editor = lecture + écriture courante ; admin = tout, dont la suppression
 * de contacts et la configuration (étapes, étiquettes, membres).
 */
export type WorkspaceAction = "read" | "write" | "delete" | "configure";

const ALLOWED_ROLES: Record<WorkspaceAction, readonly WorkspaceRole[]> = {
  read: ["admin", "editor", "viewer"],
  write: ["admin", "editor"],
  delete: ["admin"],
  configure: ["admin"],
};

export function can(role: WorkspaceRole, action: WorkspaceAction): boolean {
  return ALLOWED_ROLES[action].includes(role);
}
