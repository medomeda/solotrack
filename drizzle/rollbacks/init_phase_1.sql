-- ROLLBACK de la migration « init_phase_1 » (drizzle/0000_init_phase_1.sql)
-- ⚠️ CE SCRIPT SUPPRIME LES 14 TABLES ET TOUTES LEURS DONNÉES — vérifier la base visée (blm_dev ou blm_test) avant de l'exécuter.
-- À exécuter manuellement avec le rôle propriétaire des tables. Claude ne l'exécute jamais.
-- Ordre : tables dépendantes d'abord, jamais de CASCADE (on ne supprime que ce que la migration a créé).
BEGIN;

DROP TABLE IF EXISTS "interactions";
DROP TABLE IF EXISTS "contact_tags";
DROP TABLE IF EXISTS "contacts";
DROP TABLE IF EXISTS "tags";
DROP TABLE IF EXISTS "pipeline_stages";
DROP TABLE IF EXISTS "sources";
DROP TABLE IF EXISTS "invitation";
DROP TABLE IF EXISTS "member";
DROP TABLE IF EXISTS "session";
DROP TABLE IF EXISTS "account";
DROP TABLE IF EXISTS "verification";
DROP TABLE IF EXISTS "rate_limit";
DROP TABLE IF EXISTS "user";
DROP TABLE IF EXISTS "organization";

COMMIT;

-- Pour pouvoir rejouer ensuite `drizzle-kit migrate`, retirer à la main la ligne de cette migration
-- dans la table de suivi « drizzle.__drizzle_migrations » (la plus récente), sinon Drizzle la croira déjà appliquée.
