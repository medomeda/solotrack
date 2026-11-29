-- ROLLBACK de la migration « quiz_capture » (0003)
-- ⚠️ CE SCRIPT SUPPRIME LES COLONNES answer_ids ET captured_at DE quiz_submissions (réponses figées et dates de capture).
-- Contacts, Étiquettes et Activités (dont « quiz_completed ») sont conservés.
-- ⚠️ Le code de l'ADR 005 lit ces colonnes : revenir aussi au code antérieur (commit 91540bf). Des contenus de quiz
-- enregistrés au format v2 seraient alors illisibles par l'ancien code.
-- Après exécution, la table de suivi de Drizzle (drizzle.__drizzle_migrations) ne reflète plus l'état réel :
-- retirer la ligne de la migration 0003 avant de rejouer « drizzle-kit migrate ».
BEGIN;

DROP INDEX IF EXISTS "quiz_submissions_workspace_quiz_captured_at_idx";
ALTER TABLE "quiz_submissions" DROP CONSTRAINT IF EXISTS "quiz_submissions_answer_ids_ck";
ALTER TABLE "quiz_submissions" DROP CONSTRAINT IF EXISTS "quiz_submissions_captured_ck";
ALTER TABLE "quiz_submissions" DROP COLUMN IF EXISTS "captured_at";
ALTER TABLE "quiz_submissions" DROP COLUMN IF EXISTS "answer_ids";

COMMIT;
