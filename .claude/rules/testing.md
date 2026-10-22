# Testing

## Répartition
- **Vitest** : logique métier pure (services, utils, validations Zod) — rapide, isolé
- **Playwright** : parcours utilisateur critiques (auth, gestion des contacts, parcours commercial, import)

## Ce qui DOIT être testé (non négociable)
1. Inscription / connexion / déconnexion
2. **Isolation multi-tenant** : un membre du workspace A ne peut ni lire ni modifier une donnée du workspace B
3. Création / lecture / mise à jour / suppression d'un contact, avec création de l'Activité correspondante
4. Proxy de protection des routes — ex-middleware de Next.js 16 (un utilisateur non connecté ne peut pas accéder à `/dashboard`)
5. Contrat `POST /api/contacts` (upsert par email) — point d'entrée des phases futures
6. Flux de paiement Stripe complet (à partir de la Phase 6)

## Convention de fichiers
- Tests unitaires : `[nom].test.ts` à côté du fichier testé
- Tests E2E : `e2e/[parcours].spec.ts`

## Structure d'un test unitaire
```ts
import { describe, it, expect } from 'vitest';

describe('createContact', () => {
  it('rejette un email invalide', async () => {
    const result = await createContact({ email: 'pas-un-email', pipelineStageId: '1' });
    expect(result.success).toBe(false);
  });
});
```

## Règle pour l'agent QA
Avant de marquer une feature comme terminée dans `docs/TASKS.md`, l'agent QA doit :
1. Vérifier qu'un test existe pour le chemin nominal ET pour au moins un cas d'erreur
2. Lancer `npm run test` et `npm run test:e2e` (si applicable) — ne jamais cocher sans exécution réelle
3. Signaler toute régression avant de continuer
