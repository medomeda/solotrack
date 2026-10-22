---
description: Met en place l'authentification (NextAuth) avec les providers demandés
argument-hint: "<providers séparés par des virgules, ex: google,email>"
---

# /setup-auth

## Ce que Claude doit faire
1. Installer et configurer NextAuth.js dans `src/lib/auth.ts`
2. Ajouter les providers demandés (google, github, email/password) — un seul provider "email"
   utilise l'adaptateur Prisma + hash bcrypt, jamais de mot de passe en clair
3. Créer le middleware de protection des routes (`src/middleware.ts`) pour tout `(dashboard)`
4. Activer l'agent `frontend` pour les pages login/register/reset-password
5. Ajouter les variables nécessaires à `.env.example` (`NEXTAUTH_SECRET`, clés OAuth par provider)
6. Écrire les tests E2E du parcours "inscription → connexion → accès dashboard → déconnexion"

## Contraintes
- Jamais de session côté client non vérifiée côté serveur pour une action sensible
- Les emails de vérification passent par le service `resend` déjà configuré, pas un envoi ad-hoc
