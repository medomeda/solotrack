import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  foreignKey,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";

import {
  ACQUISITION_CHANNELS,
  CONSENT_STATUSES,
  CONSENT_WITHDRAWN_REASONS,
  CONTACT_TYPES,
  TRAFFIC_FIELD_MAX_LENGTH,
} from "@/db/constants";

import { organization } from "./auth";
import { consentAttestations } from "./consent-attestations";
import { pipelineStages } from "./pipeline-stages";
import { sources } from "./sources";

export const contacts = pgTable(
  "contacts",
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
    // Normalisé (lower + trim) par le service ; le CHECK est un filet de sécurité
    email: text("email").notNull(),
    firstName: text("first_name"),
    lastName: text("last_name"),
    phone: text("phone"),
    type: text("type").notNull().default("prospect"),
    // Origine : définie à la création, lecture seule ensuite
    sourceId: uuid("source_id"),
    pipelineStageId: uuid("pipeline_stage_id"),
    // Saisie manuelle uniquement
    leadScore: integer("lead_score").notNull().default(0),
    // Date et source de la PREUVE du consentement (null = aucune). N'accordent rien à elles seules : seul `consentStatus`
    // = 'granted' rend un contact éligible (ADR 008 §3), car un ancien quiz peut porter une date sans promesse d'e-mail.
    consentAt: timestamp("consent_at", { withTimezone: true }),
    consentSource: text("consent_source"),
    // Consentement marketing (ADR 008 §3) : 'unknown' par défaut (aussi pour les lignes existantes), 'granted', 'withdrawn'
    consentStatus: text("consent_status").notNull().default("unknown"),
    // Version du texte de consentement acceptée (quiz : `quiz_versions.consent_version`), null sinon
    consentTextVersion: integer("consent_text_version"),
    // Attestation en masse à l'origine du consentement valide, le cas échéant
    consentAttestationId: uuid("consent_attestation_id"),
    // Désinscription : date et origine, présentes ensemble et seulement si `consent_status = 'withdrawn'`
    consentWithdrawnAt: timestamp("consent_withdrawn_at", { withTimezone: true }),
    consentWithdrawnReason: text("consent_withdrawn_reason"),
    // Injoignable : rebond définitif (null = joignable). Remis à null seulement si l'adresse e-mail change.
    unreachableAt: timestamp("unreachable_at", { withTimezone: true }),
    notes: text("notes"),
    // Premier contact (ADR 007) : canal et campagne du passage qui a CRÉÉ le contact par une capture. Figés à la création
    // (jamais écrasés, même pour un contact existant qui repasse). NULL = « Non attribué » (import, saisie manuelle, API).
    acquisitionChannel: text("acquisition_channel"),
    // utm_campaign normalisé (minuscules, sans accents, tirets), au plus 100 caractères
    acquisitionCampaign: text("acquisition_campaign"),
    // Vrai si le canal vient de « Comment nous avez-vous connu ? » (déclaré) plutôt que d'une mesure (UTM, référent)
    isAcquisitionDeclared: boolean("is_acquisition_declared").notNull().default(false),
  },
  (t) => [
    unique("contacts_workspace_email_uq").on(t.workspaceId, t.email),
    // Cible des clés étrangères composites
    unique("contacts_workspace_id_uq").on(t.workspaceId, t.id),
    check("contacts_email_normalized_ck", sql`${t.email} = lower(btrim(${t.email}))`),
    check("contacts_email_not_empty_ck", sql`length(${t.email}) > 0`),
    check("contacts_type_ck", sql`${t.type} in (${sql.raw(CONTACT_TYPES.map((v) => `'${v}'`).join(", "))})`),
    check("contacts_lead_score_ck", sql`${t.leadScore} >= 0`),
    check(
      "contacts_acquisition_channel_ck",
      sql`${t.acquisitionChannel} is null or ${t.acquisitionChannel} in (${sql.raw(ACQUISITION_CHANNELS.map((v) => `'${v}'`).join(", "))})`,
    ),
    // Campagne et drapeau « déclaré » n'ont de sens qu'avec un canal
    check(
      "contacts_acquisition_detail_ck",
      sql`(${t.acquisitionChannel} is not null or (${t.acquisitionCampaign} is null and not ${t.isAcquisitionDeclared})) and (${t.acquisitionCampaign} is null or char_length(${t.acquisitionCampaign}) between 1 and ${sql.raw(String(TRAFFIC_FIELD_MAX_LENGTH))})`,
    ),
    check(
      "contacts_consent_status_ck",
      sql`${t.consentStatus} in (${sql.raw(CONSENT_STATUSES.map((v) => `'${v}'`).join(", "))})`,
    ),
    check(
      "contacts_consent_withdrawn_reason_ck",
      sql`${t.consentWithdrawnReason} is null or ${t.consentWithdrawnReason} in (${sql.raw(CONSENT_WITHDRAWN_REASONS.map((v) => `'${v}'`).join(", "))})`,
    ),
    // Cohérence : retiré <=> date et motif présents ; valide => preuve (date et source) présente
    check(
      "contacts_consent_coherence_ck",
      sql`((${t.consentStatus} = 'withdrawn') = (${t.consentWithdrawnAt} is not null)) and ((${t.consentWithdrawnAt} is null) = (${t.consentWithdrawnReason} is null)) and (${t.consentStatus} <> 'granted' or (${t.consentAt} is not null and ${t.consentSource} is not null))`,
    ),
    check("contacts_consent_text_version_ck", sql`${t.consentTextVersion} is null or ${t.consentTextVersion} >= 1`),
    // MATCH SIMPLE : non évaluée si source_id / pipeline_stage_id est null
    foreignKey({
      name: "contacts_source_fk",
      columns: [t.workspaceId, t.sourceId],
      foreignColumns: [sources.workspaceId, sources.id],
    }).onDelete("restrict"),
    foreignKey({
      name: "contacts_pipeline_stage_fk",
      columns: [t.workspaceId, t.pipelineStageId],
      foreignColumns: [pipelineStages.workspaceId, pipelineStages.id],
    }).onDelete("restrict"),
    // Pièce justificative : jamais supprimée tant qu'un contact y renvoie
    foreignKey({
      name: "contacts_consent_attestation_fk",
      columns: [t.workspaceId, t.consentAttestationId],
      foreignColumns: [consentAttestations.workspaceId, consentAttestations.id],
    }).onDelete("restrict"),
    index("contacts_workspace_stage_idx").on(t.workspaceId, t.pipelineStageId),
    index("contacts_workspace_created_at_idx").on(t.workspaceId, t.createdAt.desc()),
    index("contacts_workspace_type_idx").on(t.workspaceId, t.type),
    index("contacts_workspace_source_idx").on(t.workspaceId, t.sourceId),
    // Filtre « Canal » de la Liste et décompte « nouveaux contacts par canal » sur une période (ADR 007)
    index("contacts_workspace_channel_created_at_idx").on(t.workspaceId, t.acquisitionChannel, t.createdAt),
    // Filtre « Consentement » et règle d'éligibilité (ADR 008 §3)
    index("contacts_workspace_consent_status_idx").on(t.workspaceId, t.consentStatus),
    index("contacts_workspace_name_idx").on(t.workspaceId, t.lastName, t.firstName),
  ],
);
