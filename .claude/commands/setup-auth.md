---
description: Met en place l'authentification (BetterAuth + plugin organization = workspace) avec les providers demandés
argument-hint: "<providers séparés par des virgules, ex: google,email>"
---

# /setup-auth

Stack actée par `docs/adr/001-stack-auth-donnees.md` : BetterAuth + Drizzle + PostgreSQL.
Épic concerné : **1.6 Fondations techniques** (`docs/TASKS.md`). Utiliser le mode plan : sujet sensible.

## Prérequis
- Schéma de base initialisé (`/init-mvp` passé) et base locale démarrée (`docker compose up -d`)
- Choix des providers confirmé avec l'utilisateur (le PRD n'en impose aucun)

## Ce que Claude doit faire
1. Installer et configurer BetterAuth dans `src/lib/auth.ts` avec l'adaptateur Drizzle (`provider: 'pg'`)
   et le plugin **organization** : une *organization* = un **workspace** (vocabulaire de l'interface : « workspace »)
2. Générer le schéma d'authentification avec la CLI BetterAuth, l'intégrer dans `src/db/schema/`, puis passer
   par `/migrate-db` pour la migration — jamais d'application directe en base
3. **Identifiants UUID** (ADR 001) : configurer la génération d'UUID côté BetterAuth (option `advanced.database.generateId`,
   à vérifier dans la documentation de la version installée) et utiliser des colonnes `uuid` dans le schéma
4. Définir les rôles du plugin : `admin`, `editor` (éditeur), `viewer` (lecture seule)
5. Ajouter les providers demandés (google, github, email/password) ; l'email/password utilise le hachage intégré
   de BetterAuth, jamais de mot de passe en clair ni de hachage maison
6. Créer `src/server/services/workspace-context.ts` : `getWorkspaceContext()` → `{ userId, workspaceId, role }`
   ou `null` (session absente, aucun workspace actif, ou non-membre). Le `workspaceId` vient de la session côté serveur,
   jamais de l'input client (voir `security.md` §1)
7. Onboarding : à la première connexion, créer le workspace et ses valeurs par défaut (5 étapes de pipeline,
   3 étiquettes — voir épic 1.6), dans une seule transaction
8. Proxy de protection des routes `(dashboard)` (Next.js 16 : le template fournit `proxy.disabled.ts`, à renommer en `proxy.ts` ; confirmer dans la documentation de la version installée) : vérification optimiste du cookie de session pour la
   redirection, **la vérification réelle reste côté serveur** dans chaque Server Action et page
9. Activer le rate limiting intégré de BetterAuth sur les routes d'authentification
10. Activer l'agent `frontend` pour les pages login/register/reset-password
11. Ajouter à `.env.example` : clés OAuth par provider (`BETTER_AUTH_SECRET` et `BETTER_AUTH_URL` y sont déjà)
12. Écrire les tests : E2E « inscription → connexion → accès dashboard → déconnexion », proxy (utilisateur non connecté
    refusé sur `/dashboard`) et **test d'isolation** (un membre du workspace A ne voit rien du workspace B)

## Contraintes
- Jamais de session côté client non vérifiée côté serveur pour une action sensible
- Messages d'erreur d'authentification génériques (pas de « utilisateur introuvable » distinct de « mauvais mot de passe »)
- Les emails de vérification et de réinitialisation passent par Resend (à configurer a minima si ce n'est pas déjà fait, et à signaler), pas un envoi ad-hoc
- Aucun token ni secret dans les logs
