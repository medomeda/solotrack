import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import {
  EMAIL_CAMPAIGN_NAME_MAX_LENGTH,
  EMAIL_CAMPAIGN_STATUSES,
  EMAIL_PREVIEW_MAX_LENGTH,
  EMAIL_SUBJECT_MAX_LENGTH,
  EMAIL_TARGET_MODES,
  EMAIL_TARGET_TAGS_MAX,
} from "@/db/constants";

import { organization, user } from "./auth";
import { contacts } from "./contacts";
import { emailTemplates } from "./email-templates";

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

// Campagnes : envois ponctuels (ADR 008 §5). Le contenu est un document de blocs validé par Zod
// (`{ version: 1, firstNameFallback, blocks: [...] }`), jamais du HTML. Modifiable seulement tant que `status = 'draft'`
// (verrou porté par la requête `UPDATE … WHERE status = 'draft'`) : « Envoyer » fige le contenu et la liste des destinataires.
export const emailCampaigns = pgTable(
  "email_campaigns",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // Nom interne (liste des Campagnes), jamais envoyé
    name: text("name").notNull(),
    // Peut contenir `{{prenom}}` (seule variable permise) ; vide possible en brouillon, bloquant au lancement
    subject: text("subject").notNull().default(""),
    previewText: text("preview_text"),
    content: jsonb("content")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{"version":1,"firstNameFallback":"","blocks":[]}'::jsonb`),
    status: text("status").notNull().default("draft"),
    // Ciblage : un seul mode à la fois ; null tant que l'utilisateur n'a pas choisi (brouillon)
    targetMode: text("target_mode"),
    // PAS de clé étrangère (voir ADR 008 §5) : supprimer un Segment ne doit ni être bloqué par un brouillon ni effacer
    // l'historique d'une Campagne envoyée. Existence revérifiée dans le workspace à chaque lecture et au lancement.
    targetSegmentId: uuid("target_segment_id"),
    targetTagIds: uuid("target_tag_ids").array().notNull().default(sql`'{}'::uuid[]`),
    // Description du ciblage figée au lancement (« Segment Anciens clients », « 2 Étiquettes »…)
    targetLabel: text("target_label"),
    // Renseignés au lancement, figés ensuite
    recipientCount: integer("recipient_count"),
    // { unknown_consent: n, unsubscribed: n, unreachable: n, invalid_email: n }
    excludedCounts: jsonb("excluded_counts").$type<Record<string, number>>(),
    // Profil de marque au moment du lancement { displayName, color, logoUpdatedAt } : l'apparence ne change pas en cours d'envoi
    brandSnapshot: jsonb("brand_snapshot").$type<Record<string, unknown>>(),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    launchedAt: timestamp("launched_at", { withTimezone: true }),
    launchedBy: uuid("launched_by").references(() => user.id, { onDelete: "set null" }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    // Modèle d'origine (ADR 008 §18) : sert seulement à compter les utilisations. Le contenu a été COPIÉ à la création.
    // « Dupliquer » ne le recopie pas. Supprimer le Modèle détache d'abord ses Campagnes (même transaction).
    templateId: uuid("template_id"),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Cible des clés étrangères composites
    unique("email_campaigns_workspace_id_uq").on(t.workspaceId, t.id),
    // Composite : une Campagne ne peut pas pointer le Modèle d'un autre workspace. NO ACTION et non SET NULL : un SET NULL
    // composite viderait aussi `workspace_id` (NOT NULL) ; le service détache les Campagnes avant de supprimer le Modèle.
    foreignKey({
      name: "email_campaigns_template_fk",
      columns: [t.workspaceId, t.templateId],
      foreignColumns: [emailTemplates.workspaceId, emailTemplates.id],
    }).onDelete("no action"),
    check(
      "email_campaigns_name_ck",
      sql`char_length(btrim(${t.name})) between 1 and ${sql.raw(String(EMAIL_CAMPAIGN_NAME_MAX_LENGTH))} and char_length(${t.name}) <= ${sql.raw(String(EMAIL_CAMPAIGN_NAME_MAX_LENGTH))}`,
    ),
    // Objet : au plus 200 caractères, aucun saut de ligne (injection d'en-tête)
    check(
      "email_campaigns_subject_ck",
      sql`char_length(${t.subject}) <= ${sql.raw(String(EMAIL_SUBJECT_MAX_LENGTH))} and ${t.subject} !~ '[\\r\\n]'`,
    ),
    check(
      "email_campaigns_preview_ck",
      sql`${t.previewText} is null or char_length(${t.previewText}) <= ${sql.raw(String(EMAIL_PREVIEW_MAX_LENGTH))}`,
    ),
    check("email_campaigns_content_object_ck", sql`jsonb_typeof(${t.content}) = 'object'`),
    check("email_campaigns_status_ck", sql`${t.status} in (${inList(EMAIL_CAMPAIGN_STATUSES)})`),
    check(
      "email_campaigns_target_mode_ck",
      sql`${t.targetMode} is null or ${t.targetMode} in (${inList(EMAIL_TARGET_MODES)})`,
    ),
    check(
      "email_campaigns_target_tags_ck",
      sql`cardinality(${t.targetTagIds}) <= ${sql.raw(String(EMAIL_TARGET_TAGS_MAX))}`,
    ),
    // Hors brouillon : un ciblage est choisi ; en cours ou terminée : lancée ; annulée : datée
    check("email_campaigns_target_required_ck", sql`${t.status} = 'draft' or ${t.targetMode} is not null`),
    check("email_campaigns_launched_ck", sql`${t.status} not in ('sending', 'sent') or ${t.launchedAt} is not null`),
    check("email_campaigns_cancelled_ck", sql`${t.status} <> 'cancelled' or ${t.cancelledAt} is not null`),
    check("email_campaigns_counts_ck", sql`${t.recipientCount} is null or ${t.recipientCount} >= 0`),
    index("email_campaigns_workspace_status_updated_idx").on(t.workspaceId, t.status, t.updatedAt.desc()),
    index("email_campaigns_workspace_created_at_idx").on(t.workspaceId, t.createdAt.desc()),
    // Comptage des utilisations d'un Modèle et détachement à sa suppression
    index("email_campaigns_workspace_template_idx")
      .on(t.workspaceId, t.templateId)
      .where(sql`${t.templateId} is not null`),
  ],
);

// Liste FIXE d'une Campagne en mode « selection » (instantané pris depuis la Liste, ADR 008 §5) : ne bouge pas si les
// filtres ou les contacts changent. Supprimer un contact le retire ; supprimer la Campagne vide la liste.
export const emailCampaignSelection = pgTable(
  "email_campaign_selection",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    campaignId: uuid("campaign_id").notNull(),
    contactId: uuid("contact_id").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ columns: [t.campaignId, t.contactId] }),
    foreignKey({
      name: "email_campaign_selection_campaign_fk",
      columns: [t.workspaceId, t.campaignId],
      foreignColumns: [emailCampaigns.workspaceId, emailCampaigns.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "email_campaign_selection_contact_fk",
      columns: [t.workspaceId, t.contactId],
      foreignColumns: [contacts.workspaceId, contacts.id],
    }).onDelete("cascade"),
    // « Ajouter à une campagne » depuis la fiche : brouillons où figure un contact
    index("email_campaign_selection_workspace_contact_idx").on(t.workspaceId, t.contactId),
  ],
);
