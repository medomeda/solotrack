---
description: Vérifie que le projet est prêt pour un déploiement en production (Coolify, ADR 010)
argument-hint: "production | staging"
---

# /deploy-checklist

Référence : `docs/adr/010-hebergement-coolify.md` et le guide `docs/DEPLOIEMENT_COOLIFY.md`.

## Ce que Claude doit vérifier, dans l'ordre

### Code et image
1. `npm run check` (Biome) et `npm run type-check` passent sans erreur
2. `npm run test` puis `npm run test:e2e` passent sans erreur (jamais en même temps sur `blm_test`)
3. `npm run build` passe ; `npm audit --omit=dev --audit-level=high` sans alerte
4. L'image se construit et devient « healthy » en local :
   `docker compose -p blm-image-test -f docker-compose.with-db.yml -f docker-compose.local.yml up -d --build`,
   puis `http://localhost:3091/api/health` et `/api/ready` à 200, connexion de l'administrateur de test, console du
   navigateur sans violation CSP ; arrêt et suppression des volumes de CETTE pile seulement
5. `docs/TASKS.md` : toutes les tâches du lot livré sont ✅ (aucun 🟨 ni 🔁)

### Migrations
6. Les migrations Drizzle sont à jour (`npx drizzle-kit check` sans erreur) ; elles seront appliquées au démarrage
   (`DB_MIGRATE_ON_START=1`), jamais par `drizzle-kit push`
7. Chaque migration en attente a été préparée via `/migrate-db` (plan validé, `drizzle/rollbacks/<nom>.sql` présent)
8. Si le déploiement contient une migration : sauvegarde manuelle de la base juste avant (guide, section sauvegardes)

### Coolify (vérifié avec l'utilisateur, qui seul a accès à Coolify)
9. Variables du §9 de l'ADR 010 renseignées : `BETTER_AUTH_URL` (https, sans `:3090` ni `/` final), secrets
   `SERVICE_*` générés et recopiés dans un gestionnaire de mots de passe, `AUTH_SIGNUP_ENABLED` à `false`
   (sauf réouverture temporaire voulue), `TRUST_PROXY=1`
10. `BOOTSTRAP_ADMIN_PASSWORD` retiré de Coolify après la première connexion de l'administrateur
11. Domaine du service `app` saisi avec le port interne (`https://…:3090`), certificat HTTPS actif
12. Après déploiement : `https://<domaine>/api/health` et `/api/ready` à 200, service « healthy »
13. Tâches planifiées créées : envoi (`*/5 * * * *`, conteneur `app`) et sauvegarde (`0 3 * * *`, conteneur `db`) ;
    dernière exécution réussie visible dans Coolify
14. Copie des sauvegardes hors du VPS (stockage S3 compatible) configurée ; restauration testée au moins une fois
15. `TRUST_PROXY` : un `curl -H "X-Forwarded-For: 1.2.3.4"` ne change pas l'IP vue par l'application (guide, dépannage)

### Envoi d'e-mails (bascule simulé → réel)
16. Mode d'envoi voulu : `simulated` tant que le domaine n'est pas vérifié ; `resend` ensuite, avec `RESEND_API_KEY`
    (clé « envoi seulement »), `EMAIL_FROM_ADDRESS` sur le domaine vérifié (SPF, DKIM, DMARC « pass »).
    `allowlist` est refusé en production (le conteneur ne démarre pas)
17. Webhook Resend déclaré vers `https://<domaine>/api/webhooks/resend`, son `whsec_…` copié dans `RESEND_WEBHOOK_SECRET`
18. Webhooks Stripe (Phase 6) : URL de production, jamais localhost ni un tunnel

## Sortie attendue
Un rapport clair : ✅ pour chaque point validé, ❌ avec l'action corrective précise pour chaque point bloquant,
« à confirmer par l'utilisateur » pour les points Coolify que Claude ne peut pas voir.
**Ne jamais déclarer "prêt pour la production" si un seul point est en ❌.**

## Contraintes
- Cette commande ne déploie rien elle-même — elle valide et rapporte, l'utilisateur déclenche le déploiement dans Coolify
- Aucune modification de code pendant cette commande — uniquement lecture et vérification
- Jamais `docker compose down -v` sur autre chose que la pile de test `blm-image-test`
