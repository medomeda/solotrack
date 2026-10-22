---
description: Vérifie que le projet est prêt pour un déploiement en production
argument-hint: "production | staging"
---

# /deploy-checklist

## Ce que Claude doit vérifier, dans l'ordre
1. `npm run lint` et `npm run type-check` passent sans erreur
2. `npm run test` et `npm run test:e2e` passent sans erreur
3. `docs/TASKS.md` : tous les épics de la phase livrée sont ✅ (aucun 🟨 ni 🔁)
4. Toutes les variables de `.env.example` ont une valeur définie dans l'environnement cible
5. Les migrations Drizzle sont à jour (`npx drizzle-kit check` sans erreur, aucune migration non appliquée dans l'environnement cible)
6. Les webhooks Stripe pointent vers l'URL de production, pas localhost/ngrok
7. Le mode debug/verbose des logs est désactivé en production
8. Un plan de rollback existe (script `drizzle/rollbacks/<nom>.sql` pour chaque migration en attente, ou sauvegarde DB récente)
9. Chaque migration en attente a été préparée via `/migrate-db` (plan validé, rollback présent, seed à jour)

## Sortie attendue
Un rapport clair : ✅ pour chaque point validé, ❌ avec l'action corrective précise pour chaque point bloquant.
**Ne jamais déclarer "prêt pour la production" si un seul point est en ❌.**

## Contraintes
- Cette commande ne déploie rien elle-même — elle valide et rapporte, l'utilisateur déclenche le déploiement
- Aucune modification de code pendant cette commande — uniquement lecture et vérification
