-- ROLLBACK de la migration « module_quiz » (0002)
-- ⚠️ CE SCRIPT SUPPRIME LES TABLES DU MODULE QUIZ ET LEURS DONNÉES (quiz, versions publiées,
-- visites, participations, profil de marque, limitation de débit) — exporter avant d'exécuter si elles en contiennent.
-- Contacts, Étiquettes, Origines et Activités (dont les Activités « quiz_completed ») sont conservés :
-- le type « quiz_completed » et l'origine « quiz » existaient avant cette migration.
-- Après exécution, la table de suivi de Drizzle (drizzle.__drizzle_migrations) ne reflète plus l'état réel :
-- retirer la ligne de la migration 0002 avant de rejouer « drizzle-kit migrate ».
BEGIN;

DROP TABLE IF EXISTS "public_rate_limits";
DROP TABLE IF EXISTS "quiz_submissions";
DROP TABLE IF EXISTS "quiz_visits";
DROP TABLE IF EXISTS "quiz_versions";
DROP TABLE IF EXISTS "quizzes";
DROP TABLE IF EXISTS "brand_profiles";

COMMIT;
