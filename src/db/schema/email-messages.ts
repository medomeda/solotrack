import { sql } from "drizzle-orm";
import {
  check,
  date,
  foreignKey,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

import {
  EMAIL_EVENT_TYPES,
  EMAIL_MESSAGE_KINDS,
  EMAIL_MESSAGE_STATUSES,
  EMAIL_SEND_MAX_ATTEMPTS,
  EMAIL_SKIP_REASONS,
  EMAIL_TRANSPORTS,
  EMAIL_USAGE_KINDS,
} from "@/db/constants";

import { organization } from "./auth";
import { contacts } from "./contacts";
import { emailCampaigns } from "./email-campaigns";
import {
  emailSequenceEnrollments,
  emailSequenceSteps,
  emailSequenceStepVersions,
  emailSequences,
} from "./email-sequences";

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

// Messages : UNE ligne par destinataire et par Campagne, créée au lancement (liste figée) ; c'est aussi la file d'envoi
// (`status = 'queued'`). Les exclus du lancement y figurent avec `status = 'excluded'` et leur motif.
// `kind = 'test'` : e-mail de test à l'utilisateur connecté (contact_id null, adresse dans `to_email`), compté dans le plafond.
// `kind = 'sequence'` (ADR 009) : un e-mail de Séquence pour une inscription, créé par l'ordonnanceur à l'échéance.
// Exactement un parent : `campaign_id` (Campagne ou test de Campagne) OU `sequence_id` (Séquence ou test d'un e-mail de Séquence).
export const emailMessages = pgTable(
  "email_messages",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // Nul pour un message de Séquence (CHECK `email_messages_parent_ck` : toujours présent si `kind = 'campaign'`)
    campaignId: uuid("campaign_id"),
    // Séquences (ADR 009) : Séquence et e-mail de Séquence (aussi pour un test), version figée à la première réclamation,
    // inscription (seulement `kind = 'sequence'`)
    sequenceId: uuid("sequence_id"),
    sequenceStepId: uuid("sequence_step_id"),
    sequenceStepVersionId: uuid("sequence_step_version_id"),
    enrollmentId: uuid("enrollment_id"),
    // Supprimer un contact supprime ses messages (droit à l'effacement) ; null pour un test
    contactId: uuid("contact_id"),
    kind: text("kind").notNull().default("campaign"),
    status: text("status").notNull().default("queued"),
    // Clé d'idempotence métier : « campaign:<campagne>:<contact> », « test:<campagne>:<uuid> » ; Séquences (ADR 009) :
    // « sequence:<inscription>:<e-mail de Séquence> », « test:sequence:<e-mail de Séquence>:<uuid> ». L'unicité en base
    // interdit deux envois au même contact pour la même Campagne, et du même e-mail de Séquence au même inscrit.
    dedupeKey: text("dedupe_key").notNull(),
    // Adresse de destination, SEULEMENT pour un test (l'adresse d'un contact se lit sur le contact, à l'envoi)
    toEmail: text("to_email"),
    transport: text("transport"),
    // Identifiant du message chez Resend (corrélation des webhooks) ; null tant que non accepté ou si simulé
    providerMessageId: text("provider_message_id"),
    // Lot d'envoi : la clé d'idempotence Resend du lot est dérivée de cet identifiant, stable en cas de reprise
    dispatchBatchId: uuid("dispatch_batch_id"),
    attempts: integer("attempts").notNull().default(0),
    nextAttemptAt: timestamp("next_attempt_at", { withTimezone: true }).defaultNow(),
    lockedAt: timestamp("locked_at", { withTimezone: true }),
    skipReason: text("skip_reason"),
    // Code générique (jamais de message du fournisseur ni d'adresse) : rate_limited, provider_unavailable, validation, idempotency_conflict, max_attempts…
    lastErrorCode: text("last_error_code"),
    // Message rendu, conservé SEULEMENT en transport simulé (consultation, purge à 30 jours) : { subject, html, text, headers }
    rendered: jsonb("rendered").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    deliveredAt: timestamp("delivered_at", { withTimezone: true }),
    bouncedAt: timestamp("bounced_at", { withTimezone: true }),
    complainedAt: timestamp("complained_at", { withTimezone: true }),
    failedAt: timestamp("failed_at", { withTimezone: true }),
    // Lot 2 (3.4) : colonnes prêtes, non écrites au lot 1
    firstClickedAt: timestamp("first_clicked_at", { withTimezone: true }),
    firstOpenedAt: timestamp("first_opened_at", { withTimezone: true }),
    // Désinscription faite depuis CE message (statistique de la Campagne d'origine)
    unsubscribedAt: timestamp("unsubscribed_at", { withTimezone: true }),
  },
  (t) => [
    unique("email_messages_workspace_id_uq").on(t.workspaceId, t.id),
    unique("email_messages_workspace_dedupe_uq").on(t.workspaceId, t.dedupeKey),
    // Corrélation des webhooks ; l'identifiant Resend est unique sur toute la plateforme
    uniqueIndex("email_messages_provider_id_uq").on(t.providerMessageId).where(sql`${t.providerMessageId} is not null`),
    foreignKey({
      name: "email_messages_campaign_fk",
      columns: [t.workspaceId, t.campaignId],
      foreignColumns: [emailCampaigns.workspaceId, emailCampaigns.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "email_messages_sequence_fk",
      columns: [t.workspaceId, t.sequenceId],
      foreignColumns: [emailSequences.workspaceId, emailSequences.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "email_messages_sequence_step_fk",
      columns: [t.workspaceId, t.sequenceStepId],
      foreignColumns: [emailSequenceSteps.workspaceId, emailSequenceSteps.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "email_messages_sequence_step_version_fk",
      columns: [t.workspaceId, t.sequenceStepVersionId],
      foreignColumns: [emailSequenceStepVersions.workspaceId, emailSequenceStepVersions.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "email_messages_enrollment_fk",
      columns: [t.workspaceId, t.enrollmentId],
      foreignColumns: [emailSequenceEnrollments.workspaceId, emailSequenceEnrollments.id],
    }).onDelete("cascade"),
    foreignKey({
      name: "email_messages_contact_fk",
      columns: [t.workspaceId, t.contactId],
      foreignColumns: [contacts.workspaceId, contacts.id],
    }).onDelete("cascade"),
    check("email_messages_kind_ck", sql`${t.kind} in (${inList(EMAIL_MESSAGE_KINDS)})`),
    check("email_messages_status_ck", sql`${t.status} in (${inList(EMAIL_MESSAGE_STATUSES)})`),
    check(
      "email_messages_transport_ck",
      sql`${t.transport} is null or ${t.transport} in (${inList(EMAIL_TRANSPORTS)})`,
    ),
    check(
      "email_messages_skip_reason_ck",
      sql`${t.skipReason} is null or ${t.skipReason} in (${inList(EMAIL_SKIP_REASONS)})`,
    ),
    // Motif présent <=> message exclu, retiré avant envoi ou annulé
    check(
      "email_messages_skip_reason_status_ck",
      sql`(${t.status} in ('excluded', 'skipped', 'cancelled')) = (${t.skipReason} is not null)`,
    ),
    // Test <=> sans contact, avec adresse ; campagne <=> contact, sans adresse stockée
    check(
      "email_messages_kind_shape_ck",
      sql`(${t.kind} = 'test') = (${t.contactId} is null) and (${t.kind} = 'test') = (${t.toEmail} is not null)`,
    ),
    // Exactement un parent (Campagne ou Séquence) ; un message de Campagne a sa Campagne
    check(
      "email_messages_parent_ck",
      sql`num_nonnulls(${t.campaignId}, ${t.sequenceId}) = 1 and (${t.kind} <> 'campaign' or ${t.campaignId} is not null)`,
    ),
    // Séquence <=> inscription ; Séquence <=> e-mail de Séquence ; version => e-mail ; message de Séquence réclamé => version
    check(
      "email_messages_sequence_shape_ck",
      sql`(${t.kind} = 'sequence') = (${t.enrollmentId} is not null) and (${t.sequenceId} is null) = (${t.sequenceStepId} is null) and (${t.sequenceStepVersionId} is null or ${t.sequenceStepId} is not null) and (${t.kind} <> 'sequence' or ${t.status} in ('queued', 'skipped', 'cancelled') or ${t.sequenceStepVersionId} is not null)`,
    ),
    check("email_messages_attempts_ck", sql`${t.attempts} between 0 and ${sql.raw(String(EMAIL_SEND_MAX_ATTEMPTS))}`),
    check("email_messages_dedupe_key_ck", sql`char_length(${t.dedupeKey}) between 1 and 200`),
    // Un message accepté a un transport et une date d'envoi
    check(
      "email_messages_sent_ck",
      sql`${t.status} not in ('sent', 'delivered', 'bounced', 'complained') or (${t.sentAt} is not null and ${t.transport} is not null)`,
    ),
    // Un message verrouillé (en cours d'envoi) a une date de verrou et un lot
    check(
      "email_messages_sending_ck",
      sql`${t.status} <> 'sending' or (${t.lockedAt} is not null and ${t.dispatchBatchId} is not null)`,
    ),
    // File d'envoi : messages à envoyer, tous workspaces (le travailleur choisit ensuite par Campagne)
    index("email_messages_due_idx").on(t.nextAttemptAt).where(sql`${t.status} = 'queued'`),
    // Reprise des messages restés « en cours » après une interruption
    index("email_messages_stuck_idx").on(t.lockedAt).where(sql`${t.status} = 'sending'`),
    // Page d'une Campagne : décomptes par statut, liste des échecs et des exclus
    index("email_messages_workspace_campaign_status_idx").on(t.workspaceId, t.campaignId, t.status),
    // Désinscription (annule les envois en attente du contact) et Activités de la fiche
    index("email_messages_workspace_contact_idx").on(t.workspaceId, t.contactId),
    // Statistiques par e-mail de Séquence, page d'une Séquence
    index("email_messages_workspace_sequence_step_status_idx")
      .on(t.workspaceId, t.sequenceId, t.sequenceStepId, t.status)
      .where(sql`${t.sequenceId} is not null`),
    // Garde d'ordre de l'ordonnanceur : un seul message en attente par inscription
    index("email_messages_workspace_enrollment_pending_idx")
      .on(t.workspaceId, t.enrollmentId)
      .where(sql`${t.enrollmentId} is not null and ${t.status} in ('queued', 'sending')`),
  ],
);

// Événements de webhook Resend (ADR 008 §8) : sert l'IDEMPOTENCE (identifiant d'événement unique) et la statistique.
// N'est écrite qu'après vérification de la signature et rattachement à un message connu ; le workspace vient du message,
// jamais de la charge utile. `data` ne contient que des champs retenus (type de rebond, lien cliqué) : jamais d'adresse.
export const emailEvents = pgTable(
  "email_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    messageId: uuid("message_id").notNull(),
    // En-tête `svix-id` : identique à chaque nouvelle livraison du même événement
    providerEventId: text("provider_event_id").notNull(),
    type: text("type").notNull(),
    occurredAt: timestamp("occurred_at", { withTimezone: true }).notNull(),
    receivedAt: timestamp("received_at", { withTimezone: true }).notNull().defaultNow(),
    data: jsonb("data").$type<Record<string, unknown>>(),
  },
  (t) => [
    unique("email_events_provider_event_uq").on(t.providerEventId),
    foreignKey({
      name: "email_events_message_fk",
      columns: [t.workspaceId, t.messageId],
      foreignColumns: [emailMessages.workspaceId, emailMessages.id],
    }).onDelete("cascade"),
    check("email_events_type_ck", sql`${t.type} in (${inList(EMAIL_EVENT_TYPES)})`),
    check("email_events_provider_event_ck", sql`char_length(${t.providerEventId}) between 1 and 200`),
    check("email_events_data_ck", sql`${t.data} is null or jsonb_typeof(${t.data}) = 'object'`),
    index("email_events_workspace_message_idx").on(t.workspaceId, t.messageId),
    // Statistiques par période (lot 2)
    index("email_events_workspace_type_occurred_idx").on(t.workspaceId, t.type, t.occurredAt),
  ],
);

// Plafonds d'envoi (ADR 008 §7) : emplacements RÉSERVÉS par jour et par mois civil de Paris. La réservation est
// atomique (lignes verrouillées dans une courte transaction) : deux exécutions simultanées ne dépassent jamais le plafond.
export const emailUsage = pgTable(
  "email_usage",
  {
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(),
    // Jour (kind = 'day') ou premier jour du mois (kind = 'month'), à l'heure de Paris
    periodStart: date("period_start", { mode: "string" }).notNull(),
    reservedCount: integer("reserved_count").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    primaryKey({ columns: [t.workspaceId, t.kind, t.periodStart] }),
    check("email_usage_kind_ck", sql`${t.kind} in (${inList(EMAIL_USAGE_KINDS)})`),
    check("email_usage_count_ck", sql`${t.reservedCount} >= 0`),
    check("email_usage_month_start_ck", sql`${t.kind} <> 'month' or extract(day from ${t.periodStart}) = 1`),
  ],
);
