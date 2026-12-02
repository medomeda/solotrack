import { sql } from "drizzle-orm";
import { boolean, check, integer, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";

import { EMAIL_SENDER_NAME_MAX_LENGTH } from "@/db/constants";

import { organization } from "./auth";

// Réglages d'envoi du workspace (ADR 008 §1) : Expéditeur, identité légale, plafonds, mesure des ouvertures.
// Relation 1-1 (clé primaire = workspace), ligne créée au premier enregistrement ; absente = Expéditeur incomplet
// et plafonds par défaut. L'adresse d'envoi technique n'est PAS ici : domaine unique de la plateforme (EMAIL_FROM_ADDRESS).
export const emailSettings = pgTable(
  "email_settings",
  {
    workspaceId: uuid("workspace_id")
      .primaryKey()
      .references(() => organization.id, { onDelete: "cascade" }),
    // Nom affiché de l'Expéditeur ; sans retour à la ligne, chevron ni guillemet (injection d'en-tête)
    senderName: text("sender_name"),
    // Adresse de réponse : libre (ex. Gmail), normalisée par le service (minuscules, trim)
    replyToEmail: text("reply_to_email"),
    // Identité légale du pied de page (obligatoire pour envoyer)
    legalName: text("legal_name"),
    legalAddress: text("legal_address"),
    // Plafonds du workspace ; le plafond effectif est le plus bas de ces valeurs et de celles de la plateforme (variables d'environnement)
    dailyLimit: integer("daily_limit").notNull().default(500),
    monthlyLimit: integer("monthly_limit").notNull().default(10000),
    // Ouvertures : désactivé par défaut (donnée personnelle, peu fiable). Désactivé, les événements `opened` sont ignorés.
    trackOpens: boolean("track_opens").notNull().default(false),
    // Date à laquelle l'admin a confirmé avoir revu le texte de consentement de ses quiz pour l'envoi d'e-mails.
    // Seules les versions de quiz publiées APRÈS cette date accordent un consentement valide (ADR 008 §3).
    quizConsentReviewedAt: timestamp("quiz_consent_reviewed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow()
      .$onUpdate(() => new Date()),
  },
  (t) => [
    check(
      "email_settings_sender_name_ck",
      sql`${t.senderName} is null or (char_length(btrim(${t.senderName})) between 1 and ${sql.raw(String(EMAIL_SENDER_NAME_MAX_LENGTH))} and ${t.senderName} !~ '[\\r\\n<>"]')`,
    ),
    check(
      "email_settings_reply_to_ck",
      // `;` écrit \x3B : un point-virgule littéral fait couper la contrainte par drizzle-kit (SQL généré tronqué)
      sql`${t.replyToEmail} is null or (${t.replyToEmail} = lower(btrim(${t.replyToEmail})) and char_length(${t.replyToEmail}) between 3 and 254 and ${t.replyToEmail} ~ '^[^@\\s<>,\\x3B]+@[^@\\s<>,\\x3B]+$')`,
    ),
    check(
      "email_settings_legal_name_ck",
      sql`${t.legalName} is null or char_length(btrim(${t.legalName})) between 1 and 200`,
    ),
    check(
      "email_settings_legal_address_ck",
      sql`${t.legalAddress} is null or char_length(btrim(${t.legalAddress})) between 1 and 400`,
    ),
    check(
      "email_settings_limits_ck",
      sql`${t.dailyLimit} between 1 and 100000 and ${t.monthlyLimit} >= ${t.dailyLimit}`,
    ),
  ],
);
