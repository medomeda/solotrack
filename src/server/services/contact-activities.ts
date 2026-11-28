import { and, desc, eq, sql } from "drizzle-orm";

import { contacts, interactions, user } from "@/db/schema";
import { db } from "@/lib/db";
import { log } from "@/lib/logger";
import { fail, ok, type Result } from "@/lib/result";
import { ACTIVITIES_PAGE_SIZE, type NoteKind } from "@/server/schemas/contact-activities";
import type { ContactActivity, ContactActivityPage } from "@/server/services/contact-types";
import type { WorkspaceContext } from "@/server/services/workspace-context";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TIMESTAMP_REGEX = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d{1,6})?[+-]\d{2}(:\d{2})?$/;

/** Curseur opaque : horodatage exact (microsecondes) + identifiant, pour un tri stable même à date égale. */
function encodeCursor(timestamp: string, id: string): string {
  return Buffer.from(`${timestamp}|${id}`, "utf8").toString("base64url");
}

function decodeCursor(cursor: string): { timestamp: string; id: string } | null {
  const [timestamp, id, ...rest] = Buffer.from(cursor, "base64url").toString("utf8").split("|");
  if (rest.length > 0 || !timestamp || !id) return null;
  if (!TIMESTAMP_REGEX.test(timestamp) || !UUID_REGEX.test(id)) return null;
  return { timestamp, id };
}

const activityColumns = {
  id: interactions.id,
  type: interactions.type,
  content: interactions.content,
  metadata: interactions.metadata,
  authorName: user.name,
  createdAt: interactions.createdAt,
  cursorTimestamp: sql<string>`${interactions.createdAt}::text`,
};

type ActivityRow = {
  id: string;
  type: string;
  content: string | null;
  metadata: Record<string, unknown> | null;
  authorName: string | null;
  createdAt: Date;
};

function toActivity(row: ActivityRow): ContactActivity {
  return {
    id: row.id,
    type: row.type,
    content: row.content,
    metadata: row.metadata,
    authorName: row.authorName,
    createdAt: row.createdAt.toISOString(),
  };
}

async function contactExists(ctx: WorkspaceContext, contactId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: contacts.id })
    .from(contacts)
    .where(and(eq(contacts.workspaceId, ctx.workspaceId), eq(contacts.id, contactId)))
    .limit(1);
  return Boolean(row);
}

/**
 * Fil d'activité d'un contact, du plus récent au plus ancien (puis `id` décroissant), 30 par page.
 * Le contact doit appartenir au workspace (sinon NOT_FOUND, comme un contact inexistant) ; la requête filtre
 * aussi sur `workspaceId`. Seul le nom de l'auteur est exposé, jamais son e-mail.
 */
export async function listContactActivities(
  ctx: WorkspaceContext,
  contactId: string,
  options: { limit?: number; cursor?: string | null } = {},
): Promise<Result<ContactActivityPage>> {
  const limit = options.limit ?? ACTIVITIES_PAGE_SIZE;
  let after: { timestamp: string; id: string } | null = null;
  if (options.cursor) {
    after = decodeCursor(options.cursor);
    if (!after) return fail("VALIDATION");
  }

  try {
    if (!(await contactExists(ctx, contactId))) return fail("NOT_FOUND");

    const rows = await db
      .select(activityColumns)
      .from(interactions)
      .leftJoin(user, eq(user.id, interactions.createdBy))
      .where(
        and(
          eq(interactions.workspaceId, ctx.workspaceId),
          eq(interactions.contactId, contactId),
          after
            ? sql`(${interactions.createdAt}, ${interactions.id}) < (${after.timestamp}::timestamptz, ${after.id}::uuid)`
            : undefined,
        ),
      )
      .orderBy(desc(interactions.createdAt), desc(interactions.id))
      .limit(limit + 1);

    const page = rows.slice(0, limit);
    const last = page[page.length - 1];
    const nextCursor = rows.length > limit && last ? encodeCursor(last.cursorTimestamp, last.id) : null;
    return ok({ items: page.map(toActivity), nextCursor });
  } catch (e) {
    log("error", "contact_activities.list_failed", {
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return fail("INTERNAL");
  }
}

/** Note datée sur le fil d'un contact (distincte du mémo permanent `contacts.notes`). */
export async function addContactNote(
  ctx: WorkspaceContext,
  contactId: string,
  content: string,
  kind: NoteKind = "note",
): Promise<Result<ContactActivity>> {
  try {
    if (!(await contactExists(ctx, contactId))) return fail("NOT_FOUND");

    const [inserted] = await db
      .insert(interactions)
      .values({
        workspaceId: ctx.workspaceId,
        contactId,
        type: "note",
        content,
        metadata: kind === "session" ? { kind: "session" } : null,
        createdBy: ctx.userId,
      })
      .returning({ id: interactions.id });
    if (!inserted) return fail("INTERNAL");

    const [row] = await db
      .select(activityColumns)
      .from(interactions)
      .leftJoin(user, eq(user.id, interactions.createdBy))
      .where(and(eq(interactions.workspaceId, ctx.workspaceId), eq(interactions.id, inserted.id)))
      .limit(1);
    return row ? ok(toActivity(row)) : fail("INTERNAL");
  } catch (e) {
    log("error", "contact_activities.note_failed", {
      workspaceId: ctx.workspaceId,
      userId: ctx.userId,
      errorName: e instanceof Error ? e.name : "unknown",
    });
    return fail("INTERNAL");
  }
}
