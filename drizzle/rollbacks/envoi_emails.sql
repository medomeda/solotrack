-- ROLLBACK de la migration « envoi_emails » (0005, ADR 008)
-- ⚠️ CE SCRIPT SUPPRIME 7 TABLES ET 6 COLONNES : campagnes, messages et leur file, événements Resend, plafonds,
-- paramètres d'envoi, attestations de consentement, et sur « contacts » : statut de consentement, version du texte,
-- attestation, retrait (date et motif), injoignable.
-- ⚠️ APRÈS DES ENVOIS RÉELS, CE RETOUR DÉTRUIT L'HISTORIQUE DE CONSENTEMENT ET LES DÉSINSCRIPTIONS : EXPORTER AVANT.
-- Sans envoi réel (mode simulé), le retour est sans perte de données métier.
-- Le script s'arrête avec une erreur s'il existe des Activités des nouveaux types (email_clicked, email_bounced,
-- email_unsubscribed, email_resubscribed, consent_recorded, sequence_entered, sequence_exited) : les supprimer ou les
-- convertir est une décision à prendre avant, pas ici.
-- ⚠️ Le code de la Phase 3 lit ces colonnes : revenir aussi au code antérieur à l'épic 3.6.
-- Après exécution, la table de suivi de Drizzle (drizzle.__drizzle_migrations) ne reflète plus l'état réel :
-- retirer la ligne de la migration 0005 avant de rejouer « drizzle-kit migrate ».
BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "interactions"
    WHERE "type" IN ('email_clicked', 'email_bounced', 'email_unsubscribed', 'email_resubscribed', 'consent_recorded', 'sequence_entered', 'sequence_exited')
  ) THEN
    RAISE EXCEPTION 'Rollback refusé : des Activités des types ajoutés par la migration 0005 existent déjà';
  END IF;
END $$;

ALTER TABLE "interactions" DROP CONSTRAINT IF EXISTS "interactions_type_ck";
ALTER TABLE "interactions" ADD CONSTRAINT "interactions_type_ck" CHECK ("interactions"."type" in ('contact_created', 'stage_changed', 'note', 'tag_added', 'tag_removed', 'email_sent', 'appointment_booked', 'purchase', 'quiz_completed', 'call'));

-- Tables dans l'ordre inverse des dépendances
DROP TABLE IF EXISTS "email_events";
DROP TABLE IF EXISTS "email_messages";
DROP TABLE IF EXISTS "email_campaign_selection";
DROP TABLE IF EXISTS "email_campaigns";
DROP TABLE IF EXISTS "email_usage";
DROP TABLE IF EXISTS "email_settings";

-- Colonnes de contacts : contraintes et index d'abord, puis la clé vers les attestations, puis les colonnes
ALTER TABLE "contacts" DROP CONSTRAINT IF EXISTS "contacts_consent_text_version_ck";
ALTER TABLE "contacts" DROP CONSTRAINT IF EXISTS "contacts_consent_coherence_ck";
ALTER TABLE "contacts" DROP CONSTRAINT IF EXISTS "contacts_consent_withdrawn_reason_ck";
ALTER TABLE "contacts" DROP CONSTRAINT IF EXISTS "contacts_consent_status_ck";
DROP INDEX IF EXISTS "contacts_workspace_consent_status_idx";
ALTER TABLE "contacts" DROP CONSTRAINT IF EXISTS "contacts_consent_attestation_fk";
ALTER TABLE "contacts" DROP COLUMN IF EXISTS "unreachable_at";
ALTER TABLE "contacts" DROP COLUMN IF EXISTS "consent_withdrawn_reason";
ALTER TABLE "contacts" DROP COLUMN IF EXISTS "consent_withdrawn_at";
ALTER TABLE "contacts" DROP COLUMN IF EXISTS "consent_attestation_id";
ALTER TABLE "contacts" DROP COLUMN IF EXISTS "consent_text_version";
ALTER TABLE "contacts" DROP COLUMN IF EXISTS "consent_status";

DROP TABLE IF EXISTS "consent_attestations";

COMMIT;
