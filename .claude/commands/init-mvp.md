---
description: Initialise la structure complète du projet à partir du PRD
argument-hint: "[nom-du-projet]"
---

# /init-mvp

## Prérequis
`docs/PRD.md` et `docs/TASKS.md` doivent exister, et l'ADR 001 (`docs/adr/001-stack-auth-donnees.md`) doit être
acceptée. Sinon, le signaler plutôt que d'improviser.

## Ce que Claude doit faire
1. Lire `docs/PRD.md`, `docs/TASKS.md` et les ADR de `docs/adr/`
2. Activer l'agent `architect` (voir `.claude/agents/architect.md`) pour produire le schéma de données
   de la phase active, adapté au domaine métier (multi-tenant : `workspaceId` sur chaque table métier)
3. Générer la structure de dossiers selon `.claude/rules/code-style.md`
4. Créer les pages de base : accueil publique, layout dashboard protégé, layout admin si mentionné dans le PRD
5. Compléter `.env.example` et `docker-compose.yml` (déjà présents) avec les variables nécessaires à la stack
6. Activer l'agent `devops` pour poser le pipeline CI de base (`.github/workflows/ci.yml`)
7. Passer à ✅ dans `docs/TASKS.md` les tâches de l'épic 1.6 correspondant à ce qui vient d'être scaffoldé

## Sortie attendue
Un projet qui démarre avec `npm install && npm run dev` sans erreur, une base de données locale
(`docker compose up -d`) prête à recevoir la première migration via `/migrate-db`, et un premier commit proposé via `/commit-ready` (jamais auto-exécuté).

## Contraintes
- Ne pas installer de dépendance non listée dans `CLAUDE.md` sans le signaler
- Ne jamais exécuter `git commit` directement — toujours passer par `/commit-ready`
