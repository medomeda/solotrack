-- ROLLBACK de la migration « modeles_emails » (0006, ADR 008 §18, épic 3.3)
-- ⚠️ CE SCRIPT SUPPRIME LA TABLE « email_templates » (les Modèles enregistrés) et la colonne « email_campaigns.template_id ».
-- Le contenu des Campagnes reste intact : seul le lien « créée depuis le Modèle » disparaît.
-- Si des Modèles existent, les exporter d'abord : pg_dump -t email_templates
-- ⚠️ Le code de l'épic 3.3 lit cette table et cette colonne : revenir aussi au code antérieur à l'épic 3.3.
-- Après exécution, la table de suivi de Drizzle (drizzle.__drizzle_migrations) ne reflète plus l'état réel :
-- retirer la ligne de la migration 0006 (ainsi que son entrée dans drizzle/meta/_journal.json et son snapshot)
-- avant de rejouer « drizzle-kit migrate ».
BEGIN;

DROP INDEX IF EXISTS "email_campaigns_workspace_template_idx";
ALTER TABLE "email_campaigns" DROP CONSTRAINT IF EXISTS "email_campaigns_template_fk";
ALTER TABLE "email_campaigns" DROP COLUMN IF EXISTS "template_id";
DROP TABLE IF EXISTS "email_templates";

COMMIT;
