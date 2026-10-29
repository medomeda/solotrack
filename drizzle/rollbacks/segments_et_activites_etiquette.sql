-- ROLLBACK de la migration « segments_et_activites_etiquette » (0001)
-- ⚠️ CE SCRIPT SUPPRIME LA TABLE « segments » ET SES DONNÉES — vérifier avant d'exécuter.
-- Il s'arrête avec une erreur s'il existe déjà des Activités « tag_added » / « tag_removed » :
-- les supprimer ou les convertir est une décision à prendre avant, pas ici.
-- Après exécution, la table de suivi de Drizzle (drizzle.__drizzle_migrations) ne reflète plus l'état réel :
-- retirer la ligne de la migration 0001 avant de rejouer « drizzle-kit migrate ».
BEGIN;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "interactions" WHERE "type" IN ('tag_added', 'tag_removed')) THEN
    RAISE EXCEPTION 'Rollback refusé : des Activités tag_added / tag_removed existent déjà';
  END IF;
END $$;

ALTER TABLE "interactions" DROP CONSTRAINT "interactions_type_ck";
ALTER TABLE "interactions" ADD CONSTRAINT "interactions_type_ck" CHECK ("interactions"."type" in ('contact_created', 'stage_changed', 'note', 'email_sent', 'appointment_booked', 'purchase', 'quiz_completed', 'call'));

DROP TABLE IF EXISTS "segments";

COMMIT;
