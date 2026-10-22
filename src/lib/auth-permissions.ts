import { createAccessControl } from "better-auth/plugins/access";
import { adminAc, defaultStatements, memberAc } from "better-auth/plugins/organization/access";

/**
 * Rôles du workspace (ADR 001, spec Phase 1 §2).
 *
 * Ces rôles gouvernent uniquement la gestion de l'organisation elle-même (membres, invitations). Les droits sur les
 * données métier (contacts, étapes, étiquettes…) sont vérifiés dans les Server Actions à partir du rôle renvoyé par
 * `getWorkspaceContext()` : viewer = lecture seule, editor = écriture courante, admin = suppression et configuration.
 */
export const ac = createAccessControl(defaultStatements);

export const WORKSPACE_ROLES = ["admin", "editor", "viewer"] as const;
export type WorkspaceRole = (typeof WORKSPACE_ROLES)[number];

export const roles = {
  admin: ac.newRole(adminAc.statements),
  editor: ac.newRole(memberAc.statements),
  viewer: ac.newRole(memberAc.statements),
};

export function isWorkspaceRole(value: string): value is WorkspaceRole {
  return (WORKSPACE_ROLES as readonly string[]).includes(value);
}
