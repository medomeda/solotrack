import { sql } from "drizzle-orm";
import { check, foreignKey, index, jsonb, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { INTERACTION_TYPES } from "@/db/constants";

import { contacts } from "./contacts";

// Activités : historique des interactions avec un contact
export const interactions = pgTable(
  "interactions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    // TODO(setup-auth): references organization.id, onDelete cascade
    workspaceId: uuid("workspace_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    contactId: uuid("contact_id").notNull(),
    type: text("type").notNull(),
    content: text("content"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    // Nullable : actions système (import, API externe)
    // TODO(setup-auth): references user.id, onDelete set null
    createdBy: uuid("created_by"),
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
