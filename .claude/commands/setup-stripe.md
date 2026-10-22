---
description: Configure Stripe (plans, checkout, webhooks, portail client)
argument-hint: "<plan:prix ...> ex: free:0 pro:29"
---

# /setup-stripe

## Ce que Claude doit faire
1. Définir les plans dans `src/lib/plans.ts` (nom, prix, `priceId` Stripe, fonctionnalités incluses)
2. Créer la Server Action de checkout (`server/actions/billing.ts`) — utilise le skill `stripe-patterns`
3. Créer la route webhook `src/app/api/webhooks/stripe/route.ts` avec vérification de signature obligatoire
4. Gérer les événements minimaux : `checkout.session.completed`, `customer.subscription.updated`,
   `customer.subscription.deleted`
5. Ajouter le lien vers le portail client Stripe (gestion de facturation en libre-service)
6. Ajouter `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `NEXT_PUBLIC_STRIPE_*` à `.env.example`
7. Écrire un test E2E du parcours "choix de plan → checkout → retour → plan actif en DB"

## Contraintes
- Ne jamais faire confiance au retour du checkout côté client pour activer un plan — seule la
  confirmation webhook côté serveur active réellement l'abonnement
- Toujours vérifier la signature Stripe avant de parser le corps de la requête webhook
