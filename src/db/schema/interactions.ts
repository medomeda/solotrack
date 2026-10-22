import { sql } from "drizzle-orm";
import { check, foreignKey, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { INTERACTION_TYPES } from "@/db/constants";

import { organization, user } from "./auth";
import { contacts } from "./contacts";

// Activités : historique des interactions avec un contact
export const interactions = pgTable(
  "interactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    contactId: uuid("contact_id").notNull(),
    type: text("type").notNull(),
    content: text("content"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    // Nullable : actions système (import, API externe)
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
  },
  (t) => [
    check("interactions_type_ck", sql`${t.type} in (${sql.raw(INTERACTION_TYPES.map((v) => `'${v}'`).join(", "))})`),
    // Supprimer un contact supprime son historique
    foreignKey({
      name: "interactions_contact_fk",
      columns: [t.workspaceId, t.contactId],
      foreignColumns: [contacts.workspaceId, contacts.id],
    }).onDelete("cascade"),
    index("interactions_contact_created_at_idx").on(t.contactId, t.createdAt.desc()),
    index("interactions_workspace_type_idx").on(t.workspaceId, t.type),
  ],
);
