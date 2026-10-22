import { cache } from "react";

import { headers } from "next/headers";

import { and, asc, eq } from "drizzle-orm";

import { member } from "@/db/schema";
import { auth } from "@/lib/auth";
import { isWorkspaceRole, type WorkspaceRole } from "@/lib/auth-permissions";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import { ensureWorkspace } from "@/server/services/provision-workspace";

export type WorkspaceContext = { userId: string; workspaceId: string; role: WorkspaceRole };

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function findMembership(userId: string, workspaceId: string) {
  const [row] = await db
    .select({ workspaceId: member.organizationId, role: member.role })
    .from(member)
    .where(and(eq(member.userId, userId), eq(member.organizationId, workspaceId)))
    .limit(1);
  return row ?? null;
}

async function findOldestMembership(userId: string) {
  const [row] = await db
    .select({ workspaceId: member.organizationId, role: member.role })
    .from(member)
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt), asc(member.id))
    .limit(1);
  return row ?? null;
}

/**
 * Contexte workspace de la requête courante : base de l'isolation multi-tenant (security.md §1).
 * L'appartenance et le rôle sont relus en base ; rien n'est pris dans une entrée du client.
 * Renvoie `null` sans session, sans appartenance exploitable ou avec un rôle inconnu (fail secure).
 * Mémoïsé par requête (`cache` de React).
 */
export const getWorkspaceContext = cache(async (): Promise<WorkspaceContext | null> => {
  try {
    const session = await auth.api.getSession({ headers: await headers() });
    if (!session) return null;

    const { id: userId, name } = session.user;
    const activeId = session.session.activeOrganizationId;

    // 1. Organisation active de la session, seulement si l'utilisateur en est réellement membre
    let membership = activeId && UUID_REGEX.test(activeId) ? await findMembership(userId, activeId) : null;
    // 2. Sinon sa plus ancienne appartenance
    membership ??= await findOldestMembership(userId);
    // 3. Sinon première connexion : provisionnement, puis relecture en base
    if (!membership) {
      const { workspaceId } = await ensureWorkspace({ id: userId, name });
      membership = await findMembership(userId, workspaceId);
    }
    if (!membership) return null;

    if (!isWorkspaceRole(membership.role)) {
      log("warn", "workspace.unknown_role", { userId, workspaceId: membership.workspaceId });
      return null;
    }
    return { userId, workspaceId: membership.workspaceId, role: membership.role };
  } catch (e) {
    // Fail secure : toute erreur technique équivaut à « non autorisé »
    log("error", "workspace.context_failed", { message: e instanceof Error ? e.name : "unknown" });
    return null;
  }
});
