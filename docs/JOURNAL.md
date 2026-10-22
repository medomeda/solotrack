# Guide méthode & Journal de bord

## Comment utiliser ces documents

Le système documentaire du projet a quatre niveaux, du plus stable au plus opérationnel :

| Document | Rôle | Fréquence de modification |
|---|---|---|
| `docs/PRD.md` | Vision, architecture, relations entre modules | Rare — uniquement pour un changement de fond validé |
| `docs/ROADMAP.md` | Vue macro des 7 phases, niveau épic | Occasionnelle — quand le périmètre d'une phase future évolue |
| `docs/TASKS.md` | Backlog de la phase active (user stories, tâches, statut) — archivé dans `docs/phases/phase-N-backlog.md` à la clôture de la phase | Fréquente — mis à jour au fil de l'avancement |
| `docs/JOURNAL.md` (ce document, section ci-dessous) | Trace de tout écart, oubli ou amélioration découverte | À chaque révision |

**Principe :** on ne modifie jamais silencieusement un document déjà validé. Si un oubli, une erreur ou une amélioration est identifié — même sur une phase déjà considérée comme terminée — on l'inscrit d'abord dans le Journal de bord ci-dessous, puis on met à jour le document concerné en conséquence. Cela garde une trace du "pourquoi" à chaque changement, et évite de perdre le fil quand plusieurs phases sont déjà avancées.

## Comment revenir sur une phase déjà avancée

1. Ouvrir le Journal de bord et ajouter une ligne (voir tableau plus bas)
2. Identifier le document impacté (backlog de la phase, PRD de phase, ou PRD central si c'est structurel)
3. Mettre à jour le statut de la tâche concernée dans le backlog (🔁 À revoir), plutôt que de la remettre silencieusement à ⬜
4. Une fois corrigé, repasser le statut à ✅ et noter la résolution dans le Journal

Cette discipline évite deux écueils : oublier pourquoi quelque chose a changé, et perdre la trace de ce qui a été testé/validé avant de revenir en arrière.

## Journal de bord

| Date | Phase concernée | Constat | Décision | Statut |
|---|---|---|---|---|
| *(exemple)* 2026-09-20 | Phase 1 | Document initial produit | Structure documentaire validée en 4 niveaux | ✅ Clos |
| 2026-10-22 | Transverse | Adoption de l'approche B (template Claude Code) : les noms de fichiers BLM ne correspondent pas aux conventions du template | Renommage sans modification de contenu : `00-PRD-Central` → `docs/PRD.md`, `01-Roadmap-Epics-Global` → `docs/ROADMAP.md`, `02-Phase1-Backlog` → `docs/TASKS.md`, ce journal → `docs/JOURNAL.md`, approche A → `docs/reference/`. Liens internes mis à jour. Backlogs de phases closes archivés dans `docs/phases/` | ✅ Clos |
| 2026-10-22 | Phase 1 | Spécification technique et PRD de la Phase 1 cités par le backlog mais absents du dépôt | Emplacements réservés : `docs/phases/phase-1-spec-technique.md` et `docs/phases/phase-1-prd.md` | 🟨 Ouvert |
| 2026-10-22 | Transverse | Stack : le PRD prévoit Supabase (Auth + RLS), le template prévoit Prisma + BetterAuth | Tranché par l'ADR 001 : BetterAuth (plugin organization), Drizzle, PostgreSQL (Docker en local). Mise en place de l'authentification toujours reportée | ✅ Clos |
| 2026-10-22 | Phase 1 | Épic 1.6 du backlog écrit pour Supabase (schéma Supabase, policies RLS) | Tâches reformulées pour Drizzle/BetterAuth : schéma Drizzle, filtre `workspaceId` + test d'isolation, RLS différé (ADR 001). Roadmap 1.6 ajustée | ✅ Clos |
| 2026-10-22 | Transverse | Template Claude Code écrit pour Prisma | Adapté à Drizzle : skill `drizzle-patterns`, `/migrate-db` (rollbacks manuels dans `drizzle/rollbacks/`), `/setup-auth` (BetterAuth), hooks, permissions, `docker-compose.yml`, `.env.example` | ✅ Clos |
| 2026-10-22 | Transverse | Hébergeur PostgreSQL de production non choisi | À trancher avant le premier `/deploy-checklist` (Railway, Neon…), sans impact sur le code | 🟨 Ouvert |

*(Ajouter une nouvelle ligne à chaque écart constaté, dans l'ordre chronologique.)*

## Rappel des principes de méthode déjà actés

- **Développement phase-verrouillée** : une phase se termine complètement avant que la suivante ne démarre
- **Documentation avant code** : spécification technique + PRD avant toute implémentation
- **Vibecoding encadré** : l'agent de code (Claude Code ou autre) travaille à partir de ces documents, pas d'une description orale approximative — l'objectif est d'éliminer les zones d'ambiguïté qui le pousseraient à deviner
