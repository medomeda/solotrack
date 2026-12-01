-- ROLLBACK de la migration « attribution_canaux » (0004)
-- ⚠️ CE SCRIPT SUPPRIME LES COLONNES acquisition_channel, acquisition_campaign ET is_acquisition_declared DE contacts
-- (canal du premier contact, campagne, drapeau « déclaré »). Les Activités (dont « quiz_completed ») ne sont pas touchées :
-- les canaux perdus se recalculent depuis leurs UTM et référents avec le script scripts/backfill-acquisition-channel.ts
-- une fois la migration rejouée.
-- ⚠️ Le code de l'ADR 007 lit ces colonnes : revenir aussi au code antérieur à l'épic 2.5.
-- Après exécution, la table de suivi de Drizzle (drizzle.__drizzle_migrations) ne reflète plus l'état réel :
-- retirer la ligne de la migration 0004 avant de rejouer « drizzle-kit migrate ».
BEGIN;

DROP INDEX IF EXISTS "contacts_workspace_channel_created_at_idx";
ALTER TABLE "contacts" DROP CONSTRAINT IF EXISTS "contacts_acquisition_detail_ck";
ALTER TABLE "contacts" DROP CONSTRAINT IF EXISTS "contacts_acquisition_channel_ck";
ALTER TABLE "contacts" DROP COLUMN IF EXISTS "is_acquisition_declared";
ALTER TABLE "contacts" DROP COLUMN IF EXISTS "acquisition_campaign";
ALTER TABLE "contacts" DROP COLUMN IF EXISTS "acquisition_channel";

COMMIT;
