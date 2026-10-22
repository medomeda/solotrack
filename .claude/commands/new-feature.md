---
description: Scaffold complet d'un épic ou d'une user story (backend + frontend + tests) depuis docs/TASKS.md
argument-hint: "<nom-de-la-feature>"
---

# /new-feature

## Prérequis
L'épic doit exister dans `docs/TASKS.md` (backlog de la **phase active** uniquement — voir `docs/ROADMAP.md`).
S'il n'y est pas, le signaler et l'ajouter d'abord (avec une entrée dans `docs/JOURNAL.md` si c'est un oubli),
plutôt que de coder une fonctionnalité non planifiée en silence. Ne jamais coder un épic d'une phase future.
La stack (BetterAuth, Drizzle, PostgreSQL) est actée par `docs/adr/001-stack-auth-donnees.md`.

## Ce que Claude doit faire
1. Retrouver les tâches liées à cette feature dans `docs/TASKS.md`
2. Vérifier que le schéma de données couvre déjà les entités nécessaires (avec `workspaceId`) — sinon, repasser par l'agent `architect` d'abord
3. Activer l'agent `backend` : Server Actions + service métier + validation Zod
4. Activer l'agent `frontend` : composants, page(s), états de chargement/erreur/succès
5. Activer l'agent `qa` : tests unitaires + E2E si la feature fait partie des parcours critiques
6. Passer les tâches correspondantes à ✅ dans `docs/TASKS.md` (uniquement après validation QA réelle),
   et l'épic à ✅ quand son **critère de fin d'épic** est vérifié

## Contraintes
- Une seule feature à la fois — ne pas enchaîner plusieurs `/new-feature` sans validation intermédiaire
- Respecter strictement `.claude/rules/api-conventions.md` et `code-style.md`
- Si la feature révèle un besoin non prévu dans le PRD, le signaler avant d'étendre le périmètre
