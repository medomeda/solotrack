---
description: Prépare et applique une migration Prisma avec analyse de risques, confirmation et script de rollback
argument-hint: "\"<description de la migration>\" [--dry-run]"
---

# /migrate-db

Gère le cycle complet d'un changement de schéma Prisma : analyse, plan, confirmation, migration,
rollback, seed. À utiliser pour **toute** évolution de `prisma/schema.prisma` après le schéma initial.

## Utilisation
```
/migrate-db "Ajouter la table TimeEntry avec relation vers Client"
/migrate-db "Ajouter la colonne deletedAt sur Client" --dry-run
```
`--dry-run` : produire uniquement le plan et l'analyse de risques, ne rien écrire ni exécuter.

## Prérequis
- Le changement de schéma a été validé par l'agent `architect` (voir `.claude/agents/architect.md`).
  Si le schéma n'a pas été pensé par lui, repasser d'abord par `architect`.
- La tâche correspondante existe dans `docs/TASKS.md`.

## Ce que Claude doit faire (dans l'ordre)
1. Lire `prisma/schema.prisma` en entier et comparer avec le changement demandé
2. Classer les risques (voir ci-dessous) et détecter les données existantes concernées
3. **Présenter le plan et attendre une confirmation explicite** — aucune écriture avant
4. Créer la migration **sans l'appliquer** pour relire le SQL généré :
   `npx prisma migrate dev --create-only --name <nom_en_snake_case>`
5. Relire `migration.sql` : s'il contient un `DROP` ou une perte de données non annoncée dans le plan, s'arrêter et le signaler
6. Après accord, appliquer : `npx prisma migrate dev`, puis `npx prisma generate`
7. Générer le script de rollback dans `prisma/rollbacks/<nom>.sql` (voir ci-dessous)
8. Mettre à jour `prisma/seed.ts` si une table ou un enum a été ajouté
9. Cocher la tâche dans `docs/TASKS.md` **uniquement** après vérification (voir checklist), puis proposer un commit via `/commit-ready`

## Analyse des risques

### 🔴 Critique — s'arrêter, expliquer, demander une confirmation explicite
- Suppression d'une table ou d'une colonne contenant des données
- Ajout de `NOT NULL` sur une colonne existante sans valeur par défaut
- Changement de type d'une colonne (ex. `String` → `Int`)
- Renommage d'une colonne ou d'une table (Prisma génère un DROP + CREATE : perte de données)

### 🟠 Élevé — avertir et confirmer
- Ajout d'un index `UNIQUE` sur une colonne pouvant contenir des doublons
- Modification d'une clé étrangère ou d'un comportement `onDelete`
- Migration sur une grosse table (verrouillage possible)

### 🟢 Faible — exécution après confirmation du plan
- Nouvelle table, colonne nullable, index non unique, nouvelle valeur d'enum

## Format du plan présenté

```
PLAN DE MIGRATION : "<description>"
────────────────────────────────────
CHANGEMENTS      : + table TimeEntry (id, clientId, startedAt, endedAt, ...)
RISQUES          : 🟢 migration additive pure
IMPACT DONNÉES   : aucune perte possible
FICHIERS         : prisma/migrations/<horodatage>_<nom>/migration.sql
                   prisma/rollbacks/<nom>.sql
                   prisma/seed.ts (mis à jour)
COMMANDES        : npx prisma migrate dev --create-only --name <nom>
                   npx prisma migrate dev
                   (production : npx prisma migrate deploy)

Confirmer ? (oui/non)
```

## Rollback

- Fichier : `prisma/rollbacks/<nom>.sql` — **hors** du dossier `migrations/` pour ne pas interférer avec Prisma
- Généré **systématiquement**, même pour une migration simple
- Encadré par `BEGIN; ... COMMIT;` avec un commentaire d'avertissement si le script supprime des données
- **Claude ne l'exécute jamais** : il contient des `DROP`, bloqués par le hook `pre-tool-call.sh`. L'utilisateur le lance manuellement
- Ne **jamais** proposer `prisma migrate reset` comme rollback (interdit dans `settings.json`)
- En production : `prisma migrate deploy` uniquement, jamais `prisma db push`

```sql
-- prisma/rollbacks/add_time_entry.sql
-- ROLLBACK de la migration « add_time_entry »
-- ⚠️ CE SCRIPT SUPPRIME DES DONNÉES — vérifier avant d'exécuter
BEGIN;
DROP TABLE IF EXISTS "TimeEntry";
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
□ Migration appliquée en local sans erreur (npx prisma migrate dev)
□ Types régénérés (npx prisma generate) et npm run type-check sans erreur
□ Seed à jour et fonctionnel (npx prisma db seed)
□ Script de rollback présent dans prisma/rollbacks/
□ Index ajoutés sur les clés étrangères et les colonnes filtrées souvent
□ Aucune requête existante cassée (npm run test)
□ Note de migration dans docs/migrations/AAAA-MM-JJ-description.md (si changement à risque 🔴/🟠)
```

## Contraintes
- Ne jamais exécuter `prisma migrate dev` (même `--create-only`) avant la confirmation du plan
- Ne jamais écrire dans `prisma/migrations/` à la main, sauf pour corriger un SQL généré avant son application
- Ne jamais exécuter `git commit` directement — toujours passer par `/commit-ready`
