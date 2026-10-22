---
description: Prépare et applique une migration Drizzle avec analyse de risques, confirmation et script de rollback
argument-hint: "\"<description de la migration>\" [--dry-run]"
---

# /migrate-db

Gère le cycle complet d'un changement de schéma Drizzle : analyse, plan, confirmation, migration,
rollback, seed. À utiliser pour **toute** évolution du schéma dans `src/db/schema/` après le schéma initial.

## Utilisation
```
/migrate-db "Ajouter la table interactions avec relation vers contacts"
/migrate-db "Ajouter la colonne phone sur contacts" --dry-run
```
`--dry-run` : produire uniquement le plan et l'analyse de risques, ne rien écrire ni exécuter.

## Prérequis
- Le changement de schéma a été validé par l'agent `architect` (voir `.claude/agents/architect.md`).
  Si le schéma n'a pas été pensé par lui, repasser d'abord par `architect`.
- La tâche correspondante existe dans `docs/TASKS.md`.
- La base locale tourne (`docker compose up -d`) et `DATABASE_URL` est défini.

## Ce que Claude doit faire (dans l'ordre)
1. Lire `src/db/schema/` en entier et comparer avec le changement demandé
2. Classer les risques (voir ci-dessous) et détecter les données existantes concernées
3. **Présenter le plan et attendre une confirmation explicite** — aucune écriture avant
4. Générer la migration **sans l'appliquer** pour relire le SQL :
   `npx drizzle-kit generate --name <nom_en_snake_case>`
5. Relire le fichier `.sql` généré dans `drizzle/` : s'il contient un `DROP` ou une perte de données non annoncée dans le plan, s'arrêter et le signaler
6. Après accord, appliquer : `npx drizzle-kit migrate` (jamais `drizzle-kit push`, interdit)
7. Écrire **à la main** le script de rollback dans `drizzle/rollbacks/<nom>.sql` (voir ci-dessous) — `drizzle-kit` n'en génère pas
8. Mettre à jour `src/db/seed.ts` si une table ou un enum a été ajouté
9. Passer la tâche à ✅ dans `docs/TASKS.md` **uniquement** après vérification (voir checklist), puis proposer un commit via `/commit-ready`

## Analyse des risques

### 🔴 Critique — s'arrêter, expliquer, demander une confirmation explicite
- Suppression d'une table ou d'une colonne contenant des données
- Ajout de `NOT NULL` sur une colonne existante sans valeur par défaut
- Changement de type d'une colonne (ex. `text` → `integer`)
- Renommage d'une colonne ou d'une table (`drizzle-kit generate` peut proposer un DROP + CREATE : perte de données — répondre « rename » à l'invite, ou écrire le `ALTER ... RENAME` à la main)

### 🟠 Élevé — avertir et confirmer
- Ajout d'un index `UNIQUE` sur une colonne pouvant contenir des doublons
- Modification d'une clé étrangère ou d'un comportement `onDelete`
- Activation ou modification d'une politique RLS (peut masquer des données à l'application)
- Migration sur une grosse table (verrouillage possible)

### 🟢 Faible — exécution après confirmation du plan
- Nouvelle table, colonne nullable, index non unique, nouvelle valeur d'enum

## Format du plan présenté

```
PLAN DE MIGRATION : "<description>"
────────────────────────────────────
CHANGEMENTS      : + table interactions (id, workspaceId, contactId, type, metadata, ...)
RISQUES          : 🟢 migration additive pure
IMPACT DONNÉES   : aucune perte possible
FICHIERS         : drizzle/<numéro>_<nom>.sql (généré)
                   drizzle/rollbacks/<nom>.sql (écrit à la main)
                   src/db/seed.ts (mis à jour)
COMMANDES        : npx drizzle-kit generate --name <nom>
                   npx drizzle-kit migrate
                   (production : drizzle-kit migrate dans le pipeline, jamais push)

Confirmer ? (oui/non)
```

## Rollback

- Fichier : `drizzle/rollbacks/<nom>.sql` — `drizzle-kit` n'applique que les fichiers référencés par son journal (`drizzle/meta/_journal.json`), ce dossier n'interfère donc pas
- Écrit **systématiquement**, même pour une migration simple, et relu avec le SQL de migration
- Encadré par `BEGIN; ... COMMIT;` avec un commentaire d'avertissement si le script supprime des données
- **Claude ne l'exécute jamais** : il contient des suppressions de tables, bloquées par le hook `pre-tool-call.sh`. L'utilisateur le lance manuellement
- Après un rollback manuel, la table de suivi des migrations de Drizzle ne reflète plus l'état réel : le signaler à l'utilisateur et traiter la suite avec lui
- En production : `drizzle-kit migrate` uniquement, jamais `drizzle-kit push`

```sql
-- drizzle/rollbacks/add_interactions.sql
-- ROLLBACK de la migration « add_interactions »
-- ⚠️ CE SCRIPT SUPPRIME DES DONNÉES — vérifier avant d'exécuter
BEGIN;
DROP TABLE IF EXISTS "interactions";
COMMIT;
```

## Patterns pour les changements à risque

**Colonne `NOT NULL` sur une table avec des données — 3 étapes, déployées séparément**
1. Ajouter la colonne nullable
2. Remplir les lignes existantes (script de backfill séparé)
3. Ajouter la contrainte `NOT NULL`

**Renommage — 2 étapes, déployées séparément**
1. Ajouter la nouvelle colonne et copier les données (`UPDATE ... SET nouvelle = ancienne`)
2. Après validation en production, supprimer l'ancienne colonne

## Checklist post-migration
```
□ Migration appliquée en local sans erreur (npx drizzle-kit migrate)
□ npm run type-check sans erreur (les types suivent le schéma Drizzle, pas de génération séparée)
□ Seed à jour et fonctionnel (npm run db:seed)
□ Script de rollback présent dans drizzle/rollbacks/
□ Index ajoutés sur les clés étrangères et les colonnes filtrées souvent, workspaceId en tête
□ Toute nouvelle table métier porte workspaceId (et sa politique RLS si le RLS est activé)
□ Aucune requête existante cassée (npm run test)
□ Note de migration dans docs/migrations/AAAA-MM-JJ-description.md (si changement à risque 🔴/🟠)
```

## Contraintes
- Ne jamais exécuter `drizzle-kit generate` avant la confirmation du plan
- Ne jamais exécuter `drizzle-kit push` (contourne l'historique des migrations)
- Ne jamais modifier à la main un fichier de migration déjà appliqué ; corriger un SQL généré n'est permis qu'avant son application
- Ne jamais exécuter `git commit` directement — toujours passer par `/commit-ready`
