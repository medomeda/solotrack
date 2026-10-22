import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { HEX_COLOR_REGEX } from "@/db/constants";

import { organization } from "./auth";

// Étapes du parcours commercial, personnalisables par workspace
export const pipelineStages = pgTable(
  "pipeline_stages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
    name: text("name").notNull(),
    // Non unique : le réordonnancement réécrit toutes les positions en une transaction ; tri (position, id)
    position: integer("position").notNull(),
    color: text("color").notNull().default("#888888"),
  },
  (t) => [
    unique("pipeline_stages_workspace_name_uq").on(t.workspaceId, t.name),
    // Cible des clés étrangères composites
    unique("pipeline_stages_workspace_id_uq").on(t.workspaceId, t.id),
    index("pipeline_stages_workspace_position_idx").on(t.workspaceId, t.position),
    check("pipeline_stages_color_ck", sql`${t.color} ~ ${sql.raw(`'${HEX_COLOR_REGEX}'`)}`),
  ],
);
