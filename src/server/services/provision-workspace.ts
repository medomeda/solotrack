import { asc, eq, sql } from "drizzle-orm";

import type { SourceType } from "@/db/constants";
import { member, organization, pipelineStages, sources, tags } from "@/db/schema";
import type { WorkspaceRole } from "@/lib/auth-permissions";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import { paletteHex } from "@/lib/tag-palette";

import { randomBytes } from "node:crypto";

// Valeurs par défaut d'un nouveau workspace (PRD §3.1)
const CREATOR_ROLE: WorkspaceRole = "admin";

const DEFAULT_STAGES = [
  { name: "Nouveau", color: paletteHex("Ardoise") },
  { name: "Contacté", color: paletteHex("Bleu") },
  { name: "Qualifié", color: paletteHex("Ocre") },
  { name: "Client", color: paletteHex("Olive") },
  { name: "Élève actif", color: paletteHex("Menthe") },
] as const;

const DEFAULT_TAGS = [
  { name: "Chaud", color: paletteHex("Brique") },
  { name: "Tiède", color: paletteHex("Ocre") },
  { name: "Froid", color: paletteHex("Ardoise") },
] as const;

const DEFAULT_SOURCE: { name: string; type: SourceType } = { name: "Saisie manuelle", type: "manual_entry" };

function slugify(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

type Executor = Pick<typeof db, "select">;

async function findOldestWorkspaceId(executor: Executor, userId: string): Promise<string | null> {
  const [row] = await executor
    .select({ organizationId: member.organizationId })
    .from(member)
    .where(eq(member.userId, userId))
    .orderBy(asc(member.createdAt), asc(member.id))
    .limit(1);
  return row?.organizationId ?? null;
}

/**
 * Garantit qu'un utilisateur possède un workspace (organization BetterAuth) avec ses valeurs par défaut.
 * Idempotent : un utilisateur déjà membre récupère son plus ancien workspace, rien n'est créé.
 * La création est atomique (une seule transaction) et sérialisée par utilisateur via un verrou consultatif.
 * `workspaceName` (facultatif, ADR 010 §4 : administrateur initial) remplace le nom « Espace de <nom> » ; sans lui,
 * comportement inchangé. Sans effet si l'utilisateur a déjà un workspace.
 */
export async function ensureWorkspace(
  user: { id: string; name: string },
  options: { workspaceName?: string } = {},
): Promise<{ workspaceId: string }> {
  // Chemin rapide, sans verrou : cas de loin le plus courant
  const existing = await findOldestWorkspaceId(db, user.id);
  if (existing) return { workspaceId: existing };

  const { workspaceId, isNew } = await db.transaction(async (tx) => {
    // Verrou libéré à la fin de la transaction : deux premières requêtes simultanées s'enchaînent
    await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${user.id}, 0))`);

    // Revérification sous verrou : l'autre requête a pu créer le workspace entre-temps
    const alreadyCreated = await findOldestWorkspaceId(tx, user.id);
    if (alreadyCreated) return { workspaceId: alreadyCreated, isNew: false };

    const now = new Date();
    const displayName = user.name.trim() || "Mon espace";
    const customName = options.workspaceName?.trim().slice(0, 100);
    const workspaceName = customName || `Espace de ${displayName}`;
    const baseSlug = slugify(customName || displayName) || "workspace";

    const [created] = await tx
      .insert(organization)
      .values({
        name: workspaceName,
        slug: `${baseSlug}-${randomBytes(4).toString("hex")}`,
        createdAt: now,
      })
      .returning({ id: organization.id });
    if (!created) throw new Error("Création de l'organisation sans résultat");

    await tx.insert(member).values({ organizationId: created.id, userId: user.id, role: CREATOR_ROLE, createdAt: now });
    await tx.insert(pipelineStages).values(
      DEFAULT_STAGES.map((stage, position) => ({
        workspaceId: created.id,
        name: stage.name,
        color: stage.color,
        position,
      })),
    );
    await tx.insert(tags).values(DEFAULT_TAGS.map((tag) => ({ workspaceId: created.id, ...tag })));
    await tx.insert(sources).values({ workspaceId: created.id, ...DEFAULT_SOURCE });

    return { workspaceId: created.id, isNew: true };
  });

  // Identifiants uniquement : ni e-mail ni nom (security.md §3)
  if (isNew) log("info", "workspace.provisioned", { workspaceId, userId: user.id });
  return { workspaceId };
}
