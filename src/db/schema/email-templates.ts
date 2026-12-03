import { sql } from "drizzle-orm";
import { check, jsonb, pgTable, text, timestamp, unique, uniqueIndex, uuid } from "drizzle-orm/pg-core";

import { EMAIL_PREVIEW_MAX_LENGTH, EMAIL_SUBJECT_MAX_LENGTH, EMAIL_TEMPLATE_NAME_MAX_LENGTH } from "@/db/constants";

import { organization, user } from "./auth";

// Modèles : copie réutilisable de l'objet, du texte d'aperçu et des blocs d'une Campagne (ADR 008 §18, épic 3.3).
// Copie à l'usage, jamais de lien vivant : modifier ou supprimer un Modèle ne touche aucune Campagne.
// Le contenu suit le même document de blocs que les Campagnes, validé par Zod à l'écriture et à la lecture.
export const emailTemplates = pgTable(
  "email_templates",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    subject: text("subject").notNull().default(""),
    previewText: text("preview_text"),
    content: jsonb("content").$type<Record<string, unknown>>().notNull(),
    // Nullable : l'auteur supprimé ne doit pas supprimer le Modèle
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Cible de la clé étrangère composite de `email_campaigns.template_id`
    unique("email_templates_workspace_id_uq").on(t.workspaceId, t.id),
    // Nom unique par workspace, sans tenir compte de la casse (comme les Segments)
    uniqueIndex("email_templates_workspace_name_lower_uq").on(t.workspaceId, sql`lower(${t.name})`),
    check(
      "email_templates_name_ck",
      sql`char_length(btrim(${t.name})) between 1 and ${sql.raw(String(EMAIL_TEMPLATE_NAME_MAX_LENGTH))} and char_length(${t.name}) <= ${sql.raw(String(EMAIL_TEMPLATE_NAME_MAX_LENGTH))}`,
    ),
    // Objet : mêmes règles que `email_campaigns_subject_ck` (aucun saut de ligne : injection d'en-tête)
    check(
      "email_templates_subject_ck",
      sql`char_length(${t.subject}) <= ${sql.raw(String(EMAIL_SUBJECT_MAX_LENGTH))} and ${t.subject} !~ '[\\r\\n]'`,
    ),
    check(
      "email_templates_preview_ck",
      sql`${t.previewText} is null or char_length(${t.previewText}) <= ${sql.raw(String(EMAIL_PREVIEW_MAX_LENGTH))}`,
    ),
    check("email_templates_content_object_ck", sql`jsonb_typeof(${t.content}) = 'object'`),
  ],
);
