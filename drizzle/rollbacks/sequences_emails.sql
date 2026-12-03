-- ROLLBACK de la migration « sequences_emails » (0007, ADR 009, épic 3.1)
-- ⚠️ CE SCRIPT SUPPRIME 4 TABLES (Séquences, e-mails de Séquence, versions envoyées, inscriptions) et 4 colonnes de
-- « email_messages » (sequence_id, sequence_step_id, sequence_step_version_id, enrollment_id).
-- Il S'ARRÊTE avec une erreur s'il existe des messages de Séquence (kind = 'sequence', ou un message rattaché à une
-- Séquence) ou des messages sans Campagne : les supprimer ou les exporter est une décision humaine, à prendre avant.
-- Sans aucune Séquence créée, le retour est sans perte.
-- ⚠️ Le code de l'épic 3.1 lit ces tables et colonnes : revenir aussi au code antérieur à l'épic 3.1.
-- Après exécution, la table de suivi de Drizzle (drizzle.__drizzle_migrations) ne reflète plus l'état réel :
-- retirer la ligne de la migration 0007 (ainsi que son entrée dans drizzle/meta/_journal.json et son snapshot)
-- avant de rejouer « drizzle-kit migrate ».
BEGIN;

DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM "email_messages"
    WHERE "kind" = 'sequence' OR "sequence_id" IS NOT NULL OR "campaign_id" IS NULL
      OR "skip_reason" IN ('too_late', 'step_removed')
  ) THEN
    RAISE EXCEPTION 'Rollback refusé : des messages de Séquence (ou sans Campagne) existent déjà';
  END IF;
END $$;

-- email_messages : index, contraintes et colonnes ajoutés
DROP INDEX IF EXISTS "email_messages_workspace_enrollment_pending_idx";
DROP INDEX IF EXISTS "email_messages_workspace_sequence_step_status_idx";
ALTER TABLE "email_messages" DROP CONSTRAINT IF EXISTS "email_messages_sequence_shape_ck";
ALTER TABLE "email_messages" DROP CONSTRAINT IF EXISTS "email_messages_parent_ck";
ALTER TABLE "email_messages" DROP CONSTRAINT IF EXISTS "email_messages_enrollment_fk";
ALTER TABLE "email_messages" DROP CONSTRAINT IF EXISTS "email_messages_sequence_step_version_fk";
ALTER TABLE "email_messages" DROP CONSTRAINT IF EXISTS "email_messages_sequence_step_fk";
ALTER TABLE "email_messages" DROP CONSTRAINT IF EXISTS "email_messages_sequence_fk";
ALTER TABLE "email_messages" DROP COLUMN IF EXISTS "enrollment_id";
ALTER TABLE "email_messages" DROP COLUMN IF EXISTS "sequence_step_version_id";
ALTER TABLE "email_messages" DROP COLUMN IF EXISTS "sequence_step_id";
ALTER TABLE "email_messages" DROP COLUMN IF EXISTS "sequence_id";
ALTER TABLE "email_messages" ALTER COLUMN "campaign_id" SET NOT NULL;

-- CHECK de la 0006 restaurés (valeurs d'avant l'épic 3.1)
ALTER TABLE "email_messages" DROP CONSTRAINT IF EXISTS "email_messages_kind_ck";
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_kind_ck" CHECK ("email_messages"."kind" in ('campaign', 'test'));
ALTER TABLE "email_messages" DROP CONSTRAINT IF EXISTS "email_messages_skip_reason_ck";
ALTER TABLE "email_messages" ADD CONSTRAINT "email_messages_skip_reason_ck" CHECK ("email_messages"."skip_reason" is null or "email_messages"."skip_reason" in ('unknown_consent', 'unsubscribed', 'unreachable', 'invalid_email', 'campaign_cancelled'));

-- Tables dans l'ordre inverse des dépendances
DROP TABLE IF EXISTS "email_sequence_enrollments";
DROP TABLE IF EXISTS "email_sequence_step_versions";
DROP TABLE IF EXISTS "email_sequence_steps";
DROP TABLE IF EXISTS "email_sequences";

COMMIT;
