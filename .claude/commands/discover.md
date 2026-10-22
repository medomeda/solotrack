---
description: Transforme une idée brute en PRD, fonctionnalités, tâches et roadmap
argument-hint: "<description de l'idée>"
---

# /discover

> **Projet BLM** : le PRD central (`docs/PRD.md`) et la roadmap existent déjà. Ne pas relancer `/discover`
> sur une nouvelle idée : utiliser l'agent `product` pour rédiger le PRD de la phase suivante
> (`docs/phases/phase-N-prd.md`) et son backlog dans `docs/TASKS.md`.

Active l'agent **product** (voir `.claude/agents/product.md`) pour transformer l'idée fournie
en argument en un plan de développement complet.

## Utilisation
```
/discover "Un outil pour que les coachs sportifs gèrent leurs clients et leurs séances"
```

## Ce que Claude doit faire
1. Lire `.claude/agents/product.md` et suivre son processus à la lettre
2. Si l'idée est trop vague, poser au maximum 3 questions fermées avant de continuer
3. Créer ou mettre à jour, dans cet ordre :
   - `docs/PRD.md`
   - `docs/TASKS.md`
   - `docs/ROADMAP.md`
4. Mettre à jour la section 1 de `CLAUDE.md` (nom produit, one-liner, cible, statut → `scaffolding`)
5. Terminer en résumant en 5 lignes maximum ce qui a été produit, et proposer explicitement l'étape suivante : `/init-mvp`

## Contraintes
- Ne jamais écrire de code ni de schéma de données dans cette commande — uniquement `docs/PRD.md`, `docs/TASKS.md`, `docs/ROADMAP.md` + CLAUDE.md
- Le PRD doit tenir sur une page maximum — la concision est un critère de qualité, pas un raccourci
- Si `docs/PRD.md` existe déjà et diffère significativement de la nouvelle idée, le signaler explicitement
  avant d'écraser quoi que ce soit ("Un PRD existe déjà pour [produit X], veux-tu le remplacer ou créer un nouveau projet ?")
