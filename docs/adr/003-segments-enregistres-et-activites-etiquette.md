# ADR 003 — Segments enregistrés et Activités d'étiquette

**Statut** : Acceptée (migration 0001 appliquée le 2026-10-29)
**Date** : 2026-10-29
**Complète** : ADR 001 (données). Épic 1.4, dernière étape.

## Contexte

L'épic 1.4 livre recherche, filtres, tri, étiquettes et actions groupées. Reste à enregistrer un filtre sous un nom
(Segment, `docs/PRD.md` §7), ce qui demande une nouvelle table. Par ailleurs, le Journal du 2026-10-28 a relevé un écart :
l'ajout d'une étiquette ne crée aucune Activité, alors que `CLAUDE.md` §3 l'exige pour toute action sur un contact.
La contrainte `interactions_type_ck` n'a pas de type « étiquette ». Les deux changements touchent la base : une seule
migration, un seul passage par `/migrate-db`.

Les filtres d'une liste sont définis par `contactFiltersSchema` (`src/server/schemas/contact-filters.ts`) :
`q`, `types`, `stageIds`, `sourceIds`, `tagIds`, `noTag`, `createdFrom`, `createdTo`.

## Décision

### 1. Table `segments` (`src/db/schema/segments.ts`)

| Colonne | Type | Notes |
|---|---|---|
| `id` | uuid, PK, défaut aléatoire | |
| `workspace_id` | uuid, NOT NULL | FK vers `organization`, `ON DELETE CASCADE` |
| `name` | text, NOT NULL | 1 à 60 caractères après `btrim` |
| `filters` | jsonb, NOT NULL | objet de forme `contactFiltersSchema` |
| `created_by` | uuid, nullable | FK vers `user`, `ON DELETE SET NULL` (comme `interactions`) |
| `created_at`, `updated_at` | timestamptz, NOT NULL, défaut `now()` | `updated_at` mis à jour par l'application |

Contraintes et index :
- `segments_workspace_id_uq` : unique (`workspace_id`, `id`), cible de clés composites futures
- `segments_workspace_name_lower_uq` : index unique sur (`workspace_id`, `lower(name)`)
- `segments_name_ck` : `char_length(btrim(name)) between 1 and 60 and char_length(name) <= 60`
- `segments_filters_object_ck` : `jsonb_typeof(filters) = 'object'`
- `segments_workspace_created_at_idx` : (`workspace_id`, `created_at` desc), liste des Segments

Le tri et la page ne font pas partie d'un Segment : il enregistre un **filtre**, pas une vue. Le tri reste un choix
de l'utilisateur à l'ouverture.

**Choix du jsonb** : le contenu est validé par `contactFiltersSchema` (Zod) à l'écriture ET à la lecture (un Segment
écrit avec une ancienne forme doit dégrader proprement, jamais planter). Le CHECK en base garantit seulement « objet ».
Pas de colonnes par critère : les filtres évolueront (phases 2 à 4) et une migration par nouveau critère serait disproportionnée.

### 2. Points tranchés

**(a) Identifiants caducs** (étape, origine ou étiquette supprimée) : aucun nettoyage en cascade, aucune clé étrangère
dans le jsonb. À l'application du Segment, les ids qui n'existent plus dans le workspace sont **ignorés** ; l'affichage
signale « N critères ignorés (élément supprimé) » et propose de mettre le Segment à jour. Raison : supprimer une
étiquette ne doit pas réécrire silencieusement des Segments ; et ignorer un id (au lieu de l'appliquer) évite un
résultat vide trompeur. Cas limite : si **tous** les ids d'une facette sont caducs, la facette est retirée (le filtre
s'élargit) et le signalement est obligatoire. Les ids sont revalidés dans le workspace côté serveur avant usage.

**(b) Dates** (arbitré par l'utilisateur le 29/10/2026) : le Segment stocke des dates absolues (`createdFrom` /
`createdTo`) **et** peut porter une durée glissante `createdWithinDays` (entier 1 à 3650, nullable, défaut `null`), pour
que « importés il y a moins d'un mois » reste vrai sans modifier le Segment. Conséquences : (1) `contactFiltersSchema` :
ajout du champ, exclusif avec `createdFrom` ; (2) `buildContactFilterCondition` : si présent, `createdFrom` = aujourd'hui
(Europe/Paris) moins N jours ; (3) URL : paramètre dédié (`within`), le filtre « Créé » de la liste propose « depuis moins
de N jours ». Aucune migration SQL (jsonb).

**(c) Effectif** : calculé à la volée (`count` avec les filtres du Segment, filtre `workspaceId`), jamais stocké :
une colonne serait périmée à chaque ajout de contact.

**(d) Droits** (arbitré par l'utilisateur le 29/10/2026) : lecture pour tous les rôles ; création, renommage,
remplacement des filtres et suppression pour `admin` seul (permission `configure`), comme les Étapes et les
Étiquettes. Les éditeurs et lecteurs utilisent les Segments sans les modifier. Alternative écartée : `write` (admin et
éditeur), plus souple mais un éditeur aurait pu supprimer le Segment d'un collègue ; `created_by` permet de rouvrir ce
choix plus tard.

### 3. Activités d'étiquette

Deux types ajoutés à `INTERACTION_TYPES` (`INTERACTION_TYPES_PHASE_1`) : `tag_added` et `tag_removed`.
`metadata` = `{ "tagId": "<uuid>", "tagName": "<nom au moment de l'action>" }`. Le nom est copié car l'étiquette peut être
renommée ou supprimée ensuite : l'historique reste lisible. Pas de FK, pas de `content`.

La **suppression d'une étiquette n'écrit PAS** d'Activités par contact : l'action porte sur le catalogue, pas sur un
contact, et elle pourrait toucher des milliers de lignes dans une transaction pour un bruit très faible. Les Activités
`tag_added` passées conservent `tagName` ; l'écran Étiquettes affiche déjà le compteur avant suppression. Retirer une
étiquette d'un contact (à l'unité ou en groupe) écrit `tag_removed`. Une action groupée écrit une Activité par contact
réellement modifié (jamais pour un contact qui avait déjà l'étiquette).

Effet sur l'épic 1.5 (fiche contact) : la chronologie doit gérer l'icône et le libellé de ces deux types
(« Étiquette ajoutée : X », « Étiquette retirée : X »), avec repli sur `tagName` du metadata.

## Alternatives écartées

- **Colonnes dédiées par critère** : migration à chaque nouveau filtre, jointures pour les listes d'ids.
- **Tables de jointure segment_tags / segment_stages** : intégrité référentielle, mais cascade qui modifie
  silencieusement le Segment et complexité sans bénéfice à ce volume.
- **Nettoyage en cascade des ids caducs** : réécriture silencieuse de données de l'utilisateur.
- **Dates absolues seules** : un Segment « depuis le 1er octobre » devient faux avec le temps ; l'exemple du PRD ne tient pas.
- **Un type unique `tag_changed` avec action dans le metadata** : requêtes et icônes moins directes ; deux types suivent la
  logique de `stage_changed`/`contact_created`.
- **Écrire une Activité par contact à la suppression d'étiquette** : volumétrie et bruit, voir plus haut.

## Conséquences

- Une nouvelle table métier avec `workspaceId` ; toute requête filtre par `workspaceId` (jamais par `id` seul).
- Les Segments dépendent de la forme de `contactFiltersSchema` : toute évolution doit rester rétrocompatible (champs
  avec défaut) puisque les anciens Segments sont relus avec ce schéma.
- La liste des types d'Activité grossit ; `INTERACTION_TYPES` reste la source unique du CHECK et de Zod.
- La remontée de l'écart du Journal du 2026-10-28 est corrigée pour les ajouts/retraits unitaires et groupés.

## Plan de migration (à exécuter via `/migrate-db`, avec confirmation)

Opérations SQL attendues, dans l'ordre, en une seule transaction :

1. `CREATE TABLE segments (...)` avec colonnes, PK, FK `organization` (cascade) et `user` (set null)
2. `ALTER TABLE segments ADD CONSTRAINT segments_workspace_id_uq UNIQUE (workspace_id, id)`
3. `ALTER TABLE segments ADD CONSTRAINT segments_name_ck CHECK (...)` et `segments_filters_object_ck`
4. `CREATE UNIQUE INDEX segments_workspace_name_lower_uq ON segments (workspace_id, lower(name))`
5. `CREATE INDEX segments_workspace_created_at_idx ON segments (workspace_id, created_at DESC)`
6. `ALTER TABLE interactions DROP CONSTRAINT interactions_type_ck`
7. `ALTER TABLE interactions ADD CONSTRAINT interactions_type_ck CHECK (type in ('contact_created','stage_changed','note','tag_added','tag_removed','email_sent','appointment_booked','purchase','quiz_completed','call'))`

**Risques** :
- Étapes 1 à 5 : table neuve et vide, aucun verrou notable.
- Étapes 6 et 7 : `ADD CONSTRAINT CHECK` valide toutes les lignes de `interactions` sous un verrou `ACCESS EXCLUSIVE` bref ;
  la table est de petite taille à ce stade (quelques milliers de lignes), durée attendue de l'ordre de la milliseconde à la
  seconde. Aucune ligne existante ne viole le nouveau CHECK (il élargit l'ensemble). Option si la table grossit :
  `ADD CONSTRAINT ... NOT VALID` puis `VALIDATE CONSTRAINT`. Le DROP puis ADD dans la même transaction évite toute fenêtre sans contrainte.
- RLS : non encore en place (ADR 001) ; à prévoir sur `segments` quand les politiques seront déclarées.
- Aucune donnée existante n'est modifiée.

**Retour arrière** (script `rollback` attendu, dans l'ordre inverse) :
1. Vérifier qu'aucune ligne `tag_added`/`tag_removed` n'existe : `SELECT count(*) FROM interactions WHERE type IN ('tag_added','tag_removed')`.
   Si > 0, l'ajout de l'ancien CHECK échouerait : décider de les conserver (ne pas revenir en arrière sur le CHECK) ou de les exporter puis les supprimer, sur confirmation explicite de l'utilisateur (jamais de DELETE automatique).
2. `ALTER TABLE interactions DROP CONSTRAINT interactions_type_ck`, puis `ADD CONSTRAINT interactions_type_ck CHECK (type in ('contact_created','stage_changed','note','email_sent','appointment_booked','purchase','quiz_completed','call'))`
3. `DROP TABLE segments` (perte des Segments enregistrés : exporter `SELECT * FROM segments` avant si des données existent)

**Vérifications après migration** :
- `\d segments` : colonnes, contraintes et index listés ci-dessus présents
- `SELECT conname, pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'interactions_type_ck'` : contient `tag_added` et `tag_removed`
- `SELECT count(*) FROM interactions` identique avant et après
- Insertion d'essai (en transaction annulée) : nom en doublon à la casse près refusé ; nom vide ou de 61 caractères refusé ; `filters = '[]'` refusé
- `npx tsc --noEmit` propre, puis tests unitaires et E2E
