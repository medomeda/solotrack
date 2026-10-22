import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { SOURCE_TYPES } from "@/db/constants";

// Origines des contacts (import, formulaires, phases futures)
export const sources = pgTable(
  "sources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // TODO(setup-auth): references organization.id, onDelete cascade
    workspaceId: uuid("workspace_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    name: text("name").notNull(),
    type: text("type").notNull(),
  },
  (t) => [
    unique("sources_workspace_name_uq").on(t.workspaceId, t.name),
    // Cible des clés étrangères composites
    unique("sources_workspace_id_uq").on(t.workspaceId, t.id),
    check("sources_type_ck", sql`${t.type} in (${sql.raw(SOURCE_TYPES.map((v) => `'${v}'`).join(", "))})`),
  ],
);
