import { foreignKey, index, pgTable, primaryKey, timestamp, uuid } from "drizzle-orm/pg-core";

import { organization } from "./auth";
import { contacts } from "./contacts";
import { tags } from "./tags";

// Table de jointure explicite : elle porte workspace_id et les clés composites
export const contactTags = pgTable(
  "contact_tags",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    contactId: uuid("contact_id").notNull(),
    tagId: uuid("tag_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.contactId, t.tagId] }),
    // Supprimer un contact supprime ses liaisons
    foreignKey({
      name: "contact_tags_contact_fk",
      columns: [t.workspaceId, t.contactId],
      foreignColumns: [contacts.workspaceId, contacts.id],
    }).onDelete("cascade"),
    // Supprimer une étiquette retire seulement les liaisons
    foreignKey({
      name: "contact_tags_tag_fk",
      columns: [t.workspaceId, t.tagId],
      foreignColumns: [tags.workspaceId, tags.id],
    }).onDelete("cascade"),
    // Filtre par étiquette
    index("contact_tags_workspace_tag_idx").on(t.workspaceId, t.tagId, t.contactId),
  ],
);
