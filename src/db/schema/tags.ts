import { sql } from "drizzle-orm";
import { check, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { HEX_COLOR_REGEX } from "@/db/constants";

import { organization } from "./auth";

// Étiquettes de segmentation libres
export const tags = pgTable(
  "tags",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    name: text("name").notNull(),
    color: text("color").notNull().default("#888888"),
  },
  (t) => [
    unique("tags_workspace_name_uq").on(t.workspaceId, t.name),
    // Cible des clés étrangères composites
    unique("tags_workspace_id_uq").on(t.workspaceId, t.id),
    check("tags_color_ck", sql`${t.color} ~ ${sql.raw(`'${HEX_COLOR_REGEX}'`)}`),
  ],
);
