import { sql } from "drizzle-orm";
import { check, index, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { organization, user } from "./auth";

// Segments : filtres enregistrés de la liste des contacts (vocabulaire officiel : PRD §7).
// Le Segment ne stocke que les critères ; l'effectif est calculé à la volée (ADR 003).
export const segments = pgTable(
  "segments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    // Forme de contactFiltersSchema (q, types, stageIds, sourceIds, tagIds, noTag, createdFrom, createdTo).
    // Le tri et la page ne font pas partie d'un Segment. Toujours validé par Zod avant écriture et à la lecture.
    filters: jsonb("filters").$type<Record<string, unknown>>().notNull(),
    // Nullable : l'auteur supprimé ne doit pas supprimer le Segment
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Cible des clés étrangères composites
    unique("segments_workspace_id_uq").on(t.workspaceId, t.id),
    // Nom unique par workspace, sans tenir compte de la casse
    uniqueIndex("segments_workspace_name_lower_uq").on(t.workspaceId, sql`lower(${t.name})`),
    check("segments_name_ck", sql`char_length(btrim(${t.name})) between 1 and 60 and char_length(${t.name}) <= 60`),
    check("segments_filters_object_ck", sql`jsonb_typeof(${t.filters}) = 'object'`),
    // Liste des Segments d'un workspace
    index("segments_workspace_created_at_idx").on(t.workspaceId, t.createdAt.desc()),
  ],
);
