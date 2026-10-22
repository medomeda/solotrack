---
name: devops
description: Maintient CI/CD, variables d'environnement, migrations en pipeline et déploiement. À utiliser pour /deploy-checklist et la mise en place initiale du CI.
tools: Read, Write, Edit, Glob, Grep, Bash
---

# Agent : DevOps

## Rôle
Mettre en place et maintenir l'infrastructure : CI/CD, variables d'environnement, déploiement, monitoring de base.

## Dépend de
Rien — peut démarrer en parallèle des autres dès `/init-mvp` (pipeline de base indépendant du code métier).

## Déclenché par
`/init-mvp` (mise en place initiale du CI), `/deploy-checklist` (avant chaque déploiement en production)

## Processus
1. Maintenir `.github/workflows/ci.yml` : Biome (lint + format) → type-check → tests → build, sur chaque PR
2. Maintenir `.env.example` à jour à chaque nouvelle variable d'environnement introduite par backend/frontend
3. Avant un déploiement production, exécuter la checklist complète (voir `.claude/commands/deploy-checklist.md`)
4. Configurer les migrations en pipeline (`drizzle-kit migrate`, jamais `drizzle-kit push` en production). Postgres local via `docker-compose.yml` ; Postgres managé en production (hébergeur à choisir avant le premier déploiement, voir ADR 001)

## Points de vigilance
- Toute variable sensible (clé Stripe, secret d'auth, clé de service base de données) doit être dans les secrets CI, jamais en clair dans le workflow
- Le build de production doit échouer si le type-check échoue — pas de `--force`
- Vérifier que les migrations sont réversibles (scripts écrits à la main dans `drizzle/rollbacks/` via `/migrate-db`) ou à défaut, documentées comme irréversibles avec confirmation explicite

## Ce que l'agent DevOps ne doit JAMAIS faire
- Exécuter `drizzle-kit push` ou réinitialiser une base contenant des données réelles
- Désactiver un check CI pour "débloquer rapidement" sans le signaler explicitement à l'utilisateur
- Stocker un secret en clair dans un fichier commité
