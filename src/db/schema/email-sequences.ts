import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import {
  EMAIL_ENROLLMENT_EXIT_REASONS,
  EMAIL_ENROLLMENT_STATUSES,
  EMAIL_PREVIEW_MAX_LENGTH,
  EMAIL_SEQUENCE_DELAY_DAYS_MAX,
  EMAIL_SEQUENCE_NAME_MAX_LENGTH,
  EMAIL_SEQUENCE_PAUSE_REASONS,
  EMAIL_SEQUENCE_SEND_HOUR_DEFAULT,
  EMAIL_SEQUENCE_SEND_HOUR_MAX,
  EMAIL_SEQUENCE_SEND_HOUR_MIN,
  EMAIL_SEQUENCE_STATUSES,
  EMAIL_SEQUENCE_TRIGGER_TYPES,
  EMAIL_SUBJECT_MAX_LENGTH,
} from "@/db/constants";

import { organization, user } from "./auth";
import { contacts } from "./contacts";

// NB : ce fichier n'importe PAS `email-messages.ts` (c'est `email-messages.ts` qui référence ces tables) : pas de cycle.

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));
const num = (value: number) => sql.raw(String(value));

// Séquences (ADR 009) : suite d'e-mails envoyés automatiquement à chaque contact inscrit par un déclencheur.
// Déclencheur SANS clé étrangère (comme `target_segment_id`, ADR 008 §5) : supprimer l'Étiquette ou le quiz met la
// Séquence en pause (`paused_reason = 'trigger_deleted'`) dans la même transaction ; existence revérifiée dans le workspace.
export const emailSequences = pgTable(
  "email_sequences",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    status: text("status").notNull().default("draft"),
    pausedReason: text("paused_reason"),
    triggerType: text("trigger_type"),
    triggerTagId: uuid("trigger_tag_id"),
    triggerQuizId: uuid("trigger_quiz_id"),
    // Heure d'envoi, heure de Paris, des e-mails dont le délai est d'au moins un jour
    sendHour: smallint("send_hour").notNull().default(EMAIL_SEQUENCE_SEND_HOUR_DEFAULT),
    // Première activation : verrouille l'ordre des e-mails et rend leur suppression douce
    firstActivatedAt: timestamp("first_activated_at", { withTimezone: true }),
    activatedAt: timestamp("activated_at", { withTimezone: true }),
    pausedAt: timestamp("paused_at", { withTimezone: true }),
    activatedBy: uuid("activated_by").references(() => user.id, { onDelete: "set null" }),
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    // Cible des clés étrangères composites
    unique("email_sequences_workspace_id_uq").on(t.workspaceId, t.id),
    check(
      "email_sequences_name_ck",
      sql`char_length(btrim(${t.name})) between 1 and ${num(EMAIL_SEQUENCE_NAME_MAX_LENGTH)} and char_length(${t.name}) <= ${num(EMAIL_SEQUENCE_NAME_MAX_LENGTH)}`,
    ),
    check("email_sequences_status_ck", sql`${t.status} in (${inList(EMAIL_SEQUENCE_STATUSES)})`),
    check(
      "email_sequences_paused_reason_ck",
      sql`${t.pausedReason} is null or ${t.pausedReason} in (${inList(EMAIL_SEQUENCE_PAUSE_REASONS)})`,
    ),
    check(
      "email_sequences_trigger_type_ck",
      sql`${t.triggerType} is null or ${t.triggerType} in (${inList(EMAIL_SEQUENCE_TRIGGER_TYPES)})`,
    ),
    check(
      "email_sequences_send_hour_ck",
      sql`${t.sendHour} between ${num(EMAIL_SEQUENCE_SEND_HOUR_MIN)} and ${num(EMAIL_SEQUENCE_SEND_HOUR_MAX)}`,
    ),
    // Aucun déclencheur, ou exactement la référence qui correspond à son type
    check(
      "email_sequences_trigger_ck",
      sql`(${t.triggerType} is null and ${t.triggerTagId} is null and ${t.triggerQuizId} is null) or (${t.triggerType} = 'tag_added' and ${t.triggerTagId} is not null and ${t.triggerQuizId} is null) or (${t.triggerType} = 'quiz_completed' and ${t.triggerQuizId} is not null and ${t.triggerTagId} is null)`,
    ),
    // Hors brouillon, un déclencheur est choisi
    check("email_sequences_trigger_required_ck", sql`${t.status} = 'draft' or ${t.triggerType} is not null`),
    // Motif de pause présent <=> en pause ; en pause => datée
    check(
      "email_sequences_paused_ck",
      sql`(${t.status} = 'paused') = (${t.pausedReason} is not null) and (${t.status} <> 'paused' or ${t.pausedAt} is not null)`,
    ),
    // Active => activée ; hors brouillon => activée au moins une fois
    check(
      "email_sequences_activated_ck",
      sql`(${t.status} <> 'active' or ${t.activatedAt} is not null) and (${t.status} = 'draft' or ${t.firstActivatedAt} is not null)`,
    ),
    // Liste des Séquences
    index("email_sequences_workspace_updated_idx").on(t.workspaceId, t.updatedAt.desc()),
    // Inscription : Séquences actives d'un type de déclencheur
    index("email_sequences_active_trigger_idx").on(t.workspaceId, t.triggerType).where(sql`${t.status} = 'active'`),
  ],
);

// E-mails d'une Séquence (« étape » n'apparaît jamais dans l'interface, ADR 009 §1). Positions contiguës parmi les
// e-mails non supprimés, maintenues par le service ; pas d'unicité (un e-mail supprimé garde sa dernière position).
export const emailSequenceSteps = pgTable(
  "email_sequence_steps",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    sequenceId: uuid("sequence_id").notNull(),
    position: integer("position").notNull(),
    // 0 = immédiatement après l'e-mail précédent (ou l'inscription)
    delayDays: integer("delay_days").notNull().default(0),
    subject: text("subject").notNull().default(""),
    previewText: text("preview_text"),
    content: jsonb("content")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{"version":1,"firstNameFallback":"","blocks":[]}'::jsonb`),
    // +1 à chaque changement d'objet, d'aperçu ou de contenu (version figée à la première réclamation)
    revision: integer("revision").notNull().default(1),
    // Suppression douce dès que la Séquence a été activée une fois
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("email_sequence_steps_workspace_id_uq").on(t.workspaceId, t.id),
    foreignKey({
      name: "email_sequence_steps_sequence_fk",
      columns: [t.workspaceId, t.sequenceId],
      foreignColumns: [emailSequences.workspaceId, emailSequences.id],
    }).onDelete("cascade"),
    check("email_sequence_steps_position_ck", sql`${t.position} >= 0`),
    check(
      "email_sequence_steps_delay_days_ck",
      sql`${t.delayDays} between 0 and ${num(EMAIL_SEQUENCE_DELAY_DAYS_MAX)}`,
    ),
    // Objet : mêmes règles que `email_campaigns_subject_ck` (aucun saut de ligne : injection d'en-tête)
    check(
      "email_sequence_steps_subject_ck",
      sql`char_length(${t.subject}) <= ${num(EMAIL_SUBJECT_MAX_LENGTH)} and ${t.subject} !~ '[\\r\\n]'`,
    ),
    check(
      "email_sequence_steps_preview_ck",
      sql`${t.previewText} is null or char_length(${t.previewText}) <= ${num(EMAIL_PREVIEW_MAX_LENGTH)}`,
    ),
    check("email_sequence_steps_content_object_ck", sql`jsonb_typeof(${t.content}) = 'object'`),
    check("email_sequence_steps_revision_ck", sql`${t.revision} >= 1`),
    index("email_sequence_steps_workspace_sequence_position_idx").on(t.workspaceId, t.sequenceId, t.position),
  ],
);

// Contenu réellement envoyé d'un e-mail de Séquence, IMMUABLE : créé à la première réclamation d'un message de cette
// révision (`ON CONFLICT DO NOTHING` sur l'unicité de révision : création concurrente sans doublon).
export const emailSequenceStepVersions = pgTable(
  "email_sequence_step_versions",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    stepId: uuid("step_id").notNull(),
    revision: integer("revision").notNull(),
    subject: text("subject").notNull().default(""),
    previewText: text("preview_text"),
    content: jsonb("content")
      .$type<Record<string, unknown>>()
      .notNull()
      .default(sql`'{"version":1,"firstNameFallback":"","blocks":[]}'::jsonb`),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    unique("email_sequence_step_versions_workspace_id_uq").on(t.workspaceId, t.id),
    unique("email_sequence_step_versions_step_revision_uq").on(t.workspaceId, t.stepId, t.revision),
    foreignKey({
      name: "email_sequence_step_versions_step_fk",
      columns: [t.workspaceId, t.stepId],
      foreignColumns: [emailSequenceSteps.workspaceId, emailSequenceSteps.id],
    }).onDelete("cascade"),
    check("email_sequence_step_versions_revision_ck", sql`${t.revision} >= 1`),
    check(
      "email_sequence_step_versions_subject_ck",
      sql`char_length(${t.subject}) <= ${num(EMAIL_SUBJECT_MAX_LENGTH)} and ${t.subject} !~ '[\\r\\n]'`,
    ),
    check(
      "email_sequence_step_versions_preview_ck",
      sql`${t.previewText} is null or char_length(${t.previewText}) <= ${num(EMAIL_PREVIEW_MAX_LENGTH)}`,
    ),
    check("email_sequence_step_versions_content_object_ck", sql`jsonb_typeof(${t.content}) = 'object'`),
  ],
);

// Inscriptions : une seule par contact et par Séquence (unicité en base). `next_step_id` / `next_due_at` : e-mail suivant et
// son échéance, calculée depuis `anchor_at` (ADR 009 §3). Supprimer le contact supprime ses inscriptions (droit à l'effacement).
export const emailSequenceEnrollments = pgTable(
  "email_sequence_enrollments",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    sequenceId: uuid("sequence_id").notNull(),
    contactId: uuid("contact_id").notNull(),
    status: text("status").notNull().default("active"),
    exitReason: text("exit_reason"),
    nextStepId: uuid("next_step_id"),
    anchorAt: timestamp("anchor_at", { withTimezone: true }).notNull(),
    nextDueAt: timestamp("next_due_at", { withTimezone: true }),
    enrolledAt: timestamp("enrolled_at", { withTimezone: true }).notNull().defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    exitedAt: timestamp("exited_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    unique("email_sequence_enrollments_workspace_id_uq").on(t.workspaceId, t.id),
    unique("email_sequence_enrollments_once_uq").on(t.workspaceId, t.sequenceId, t.contactId),
    foreignKey({
      name: "email_sequence_enrollments_sequence_fk",
      columns: [t.workspaceId, t.sequenceId],
      foreignColumns: [emailSequences.workspaceId, emailSequences.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "email_sequence_enrollments_contact_fk",
      columns: [t.workspaceId, t.contactId],
      foreignColumns: [contacts.workspaceId, contacts.id],
    }).onDelete("cascade"),
    // NO ACTION (et non SET NULL : un SET NULL composite viderait `workspace_id`). Supprimer la Séquence efface e-mails et
    // inscriptions dans la même instruction ; le service déplace les inscriptions avant toute suppression définitive d'un e-mail.
    foreignKey({
      name: "email_sequence_enrollments_next_step_fk",
      columns: [t.workspaceId, t.nextStepId],
      foreignColumns: [emailSequenceSteps.workspaceId, emailSequenceSteps.id],
    }).onDelete("no action"),
    check("email_sequence_enrollments_status_ck", sql`${t.status} in (${inList(EMAIL_ENROLLMENT_STATUSES)})`),
    check(
      "email_sequence_enrollments_exit_reason_ck",
      sql`${t.exitReason} is null or ${t.exitReason} in (${inList(EMAIL_ENROLLMENT_EXIT_REASONS)})`,
    ),
    check(
      "email_sequence_enrollments_exit_ck",
      sql`(${t.status} = 'exited') = (${t.exitReason} is not null) and (${t.status} <> 'exited' or ${t.exitedAt} is not null)`,
    ),
    check("email_sequence_enrollments_completed_ck", sql`${t.status} <> 'completed' or ${t.completedAt} is not null`),
    check(
      "email_sequence_enrollments_next_ck",
      sql`(${t.nextStepId} is null) = (${t.nextDueAt} is null) and (${t.status} = 'active' or ${t.nextStepId} is null)`,
    ),
    // Ordonnanceur : GLOBAL, volontairement sans workspace_id en tête (le cron parcourt tous les workspaces, comme
    // `email_messages_due_idx`)
    index("email_sequence_enrollments_due_idx")
      .on(t.nextDueAt)
      .where(sql`${t.status} = 'active' and ${t.nextDueAt} is not null`),
    // Sorties (désinscription, rebond) : inscriptions actives d'un contact
    index("email_sequence_enrollments_workspace_contact_active_idx")
      .on(t.workspaceId, t.contactId)
      .where(sql`${t.status} = 'active'`),
    // Décomptes et liste des inscrits
    index("email_sequence_enrollments_workspace_sequence_status_idx").on(t.workspaceId, t.sequenceId, t.status),
  ],
);
