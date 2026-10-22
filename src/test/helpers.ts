// Utilitaires des tests d'intégration. Chaque test crée ses données avec des identifiants uniques
// et les supprime via `cleanup()` (les ON DELETE CASCADE font le reste).

import { inArray, sql } from "drizzle-orm";

import { member, organization, user } from "@/db/schema";
import { db } from "@/lib/db";

import { randomUUID } from "node:crypto";

const createdUserIds = new Set<string>();
const createdOrganizationIds = new Set<string>();

export function uniqueSuffix(): string {
  return randomUUID().slice(0, 12);
}

export async function createTestUser(label = "u"): Promise<{ id: string; name: string; email: string }> {
  const suffix = uniqueSuffix();
  const email = `${label}-${suffix}@test.invalid`;
  const [row] = await db
    .insert(user)
    .values({ name: `Test ${label} ${suffix}`, email })
    .returning({ id: user.id });
  if (!row) throw new Error("Utilisateur de test non créé");
  createdUserIds.add(row.id);
  return { id: row.id, name: `Test ${label} ${suffix}`, email };
}

export async function createTestOrganization(): Promise<string> {
  const suffix = uniqueSuffix();
  const [row] = await db
    .insert(organization)
    .values({ name: `Org test ${suffix}`, slug: `test-${suffix}`, createdAt: new Date() })
    .returning({ id: organization.id });
  if (!row) throw new Error("Organisation de test non créée");
  createdOrganizationIds.add(row.id);
  return row.id;
}

/** Enregistre un utilisateur créé hors helpers (ex. par un service) pour son nettoyage. */
export function trackUser(id: string): void {
  createdUserIds.add(id);
}

/** Supprime les organisations des utilisateurs suivis, puis les utilisateurs et organisations créés. */
export async function cleanup(): Promise<void> {
  const userIds = [...createdUserIds];
  const orgIds = new Set(createdOrganizationIds);
  if (userIds.length > 0) {
    const rows = await db
      .select({ organizationId: member.organizationId })
      .from(member)
      .where(inArray(member.userId, userIds));
    for (const row of rows) orgIds.add(row.organizationId);
  }
  if (orgIds.size > 0) await db.delete(organization).where(inArray(organization.id, [...orgIds]));
  if (userIds.length > 0) await db.delete(user).where(inArray(user.id, userIds));
  createdUserIds.clear();
  createdOrganizationIds.clear();
}

/**
 * Exécute une requête censée échouer et renvoie le SQLSTATE de l'erreur PostgreSQL (null si elle réussit).
 * Drizzle enveloppe l'erreur `pg` dans `cause`.
 */
export async function sqlState(run: () => PromiseLike<unknown>): Promise<string | null> {
  try {
    await run();
    return null;
  } catch (e) {
    let current: unknown = e;
    while (current instanceof Error) {
      const code = (current as Error & { code?: unknown }).code;
      if (typeof code === "string" && /^[0-9A-Z]{5}$/.test(code)) return code;
      current = current.cause;
    }
    throw e;
  }
}

export async function count(table: string, whereSql: ReturnType<typeof sql>): Promise<number> {
  const result = await db.execute<{ n: number }>(
    sql`select count(*)::int as n from ${sql.identifier(table)} where ${whereSql}`,
  );
  return result.rows[0]?.n ?? 0;
}
