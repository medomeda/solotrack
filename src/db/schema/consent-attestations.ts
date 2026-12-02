import { sql } from "drizzle-orm";
import { check, index, integer, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";

import { organization, user } from "./auth";

// Attestations de consentement en masse (ADR 008 §2) : une ligne par opération de l'admin, qui conserve le texte
// exact affiché, la référence de la preuve et le périmètre. Les contacts concernés pointent vers elle
// (`contacts.consent_attestation_id`) et reçoivent chacun une Activité `consent_recorded`.
// Jamais modifiée ni supprimée : c'est une pièce justificative (clé étrangère `restrict`).
export const consentAttestations = pgTable(
  "consent_attestations",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    workspaceId: uuid("workspace_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    // Nullable : l'auteur supprimé ne doit pas effacer la pièce
    createdBy: uuid("created_by").references(() => user.id, { onDelete: "set null" }),
    // Texte d'attestation tel qu'affiché à l'admin au moment de la confirmation, et son numéro de version
    statementText: text("statement_text").notNull(),
    statementVersion: integer("statement_version").notNull(),
    // Où se trouve la preuve (ex. « Export Mailchimp du 12/03/2024, classeur RGPD »). Obligatoire : l'attestation engage.
    proofReference: text("proof_reference").notNull(),
    // Description lisible du périmètre (« Segment Anciens clients », « Sélection de 214 contacts »)
    scopeLabel: text("scope_label").notNull(),
    // Nombre de contacts effectivement passés à « consentement valide » (les Désinscrits sont exclus)
    contactCount: integer("contact_count").notNull(),
  },
  (t) => [
    // Cible de la clé étrangère composite de `contacts`
    unique("consent_attestations_workspace_id_uq").on(t.workspaceId, t.id),
    check("consent_attestations_statement_ck", sql`char_length(btrim(${t.statementText})) between 1 and 2000`),
    check("consent_attestations_version_ck", sql`${t.statementVersion} >= 1`),
    check("consent_attestations_proof_ck", sql`char_length(btrim(${t.proofReference})) between 1 and 500`),
    check("consent_attestations_scope_ck", sql`char_length(btrim(${t.scopeLabel})) between 1 and 200`),
    check("consent_attestations_count_ck", sql`${t.contactCount} >= 0`),
    index("consent_attestations_workspace_created_at_idx").on(t.workspaceId, t.createdAt.desc()),
  ],
);
