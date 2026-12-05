# ADR 001 — Stack d'authentification et de données

**Statut** : Acceptée (validée par le propriétaire du projet le 2026-10-22)
**Date** : 2026-10-22

## Contexte

Le PRD (`docs/PRD.md` §4) impose un modèle **multi-tenant dès le premier jour** (`workspaceId` sur chaque table métier)
et prévoyait Supabase (Auth + RLS). Le template Claude Code du projet prévoyait Prisma + BetterAuth.
Les deux sources se contredisaient : il faut une stack unique avant l'épic 1.6 (Fondations techniques).

Besoins structurants :
- Isolation stricte entre workspaces, rôles simples (admin, éditeur, lecture seule)
- Import en masse de ~5 000 contacts avec détection de doublons par email
- Champ `metadata` JSON extensible sur les Activités (phases futures)
- Revente possible à terme : pas de dépendance forte à un fournisseur

## Décision

| Brique | Choix |
|---|---|
| Authentification | **BetterAuth**, avec son plugin *organization* (le « workspace » du PRD = une *organization* BetterAuth) |
| ORM / migrations | **Drizzle ORM** + `drizzle-kit` |
| Base de données | **PostgreSQL** — en **Docker** pour le développement local ; Postgres managé en production (hébergeur à choisir, voir ci-dessous) |

Le terme d'interface reste « workspace » côté code et documentation ; seule l'implémentation s'appuie sur le plugin.
Les rôles admin / éditeur / lecture seule sont définis via le contrôle d'accès du plugin.

## Points tranchés (validés le 2026-10-22)

1. **Isolation : filtre applicatif d'abord, puis RLS.**
   Décision : filtre `workspaceId` obligatoire dans chaque requête **dès l'épic 1.6**, couvert par un test d'isolation
   inter-workspace ; RLS PostgreSQL ajouté ensuite (politiques déclarées dans le schéma Drizzle, helper `withWorkspace()`
   qui ouvre une transaction et positionne le workspace courant, rôle applicatif non-superuser).
   Le RLS exige de vérifier la compatibilité avec le pooling de connexions de l'hébergeur de production.
2. **Type des identifiants.** BetterAuth génère par défaut des identifiants texte ; les règles du projet imposent
   `z.string().uuid()`. Soit configurer la génération d'UUID côté BetterAuth, soit assouplir la règle
   (`security.md`, `api-conventions.md`). Décision : UUID partout, pour rester cohérent avec « identifiants non devinables ».
3. **Hébergement Postgres de production** : Railway (prévu au template), Neon, Supabase en simple hébergeur Postgres…
   **Reporté** : à choisir avant le premier `/deploy-checklist`, sans impact sur le code applicatif.

## Conséquences

**Positives**
- Une seule source de vérité pour l'identité et les appartenances aux workspaces (le plugin fournit organisations,
  membres, invitations, rôles) : moins de code d'isolation écrit à la main
- Drizzle est proche du SQL, supporte les politiques RLS et les insertions en masse avec `onConflictDoNothing`
  (import de contacts), et le jsonb nativement
- PostgreSQL standard : pas de verrouillage fournisseur, portable pour la revente

**Compromis**
- `drizzle-kit` ne génère **pas** de script de rollback : `/migrate-db` et les mentions de `prisma/rollbacks/` doivent être réécrits
  (rollback manuel écrit et relu avant chaque migration risquée)
- BetterAuth est plus récent que NextAuth : suivre ses versions de près ; le schéma d'authentification est généré par sa CLI
  puis intégré au schéma Drizzle
- Docker n'est que pour le local : l'environnement de production est un second environnement à maintenir (variables, migrations en pipeline)
- Le template est écrit pour Prisma : adaptation nécessaire (liste ci-dessous)

## Adaptation du template (effectuée le 2026-10-22)

- `skills/prisma-patterns` → `skills/drizzle-patterns` ; `commands/migrate-db.md` (rollbacks manuels) ; `commands/setup-auth.md` (BetterAuth + plugin *organization*)
- `settings.json` : permissions `npx prisma …` → `npx drizzle-kit …` ; hooks `post-tool-call.sh` (`schema.prisma`) et `pre-tool-call.sh` (`prisma migrate reset`)
- `CLAUDE.md` §4 et §9, `rules/code-style.md` (`db.ts`), `rules/security.md`, agents `architect` et `devops`, `commands/init-mvp.md` et `deploy-checklist.md`
- Ajout de `docker-compose.yml` (Postgres local) et de `.env.example`
- `docs/JOURNAL.md` : entrée « Stack » close, entrées d'adaptation ajoutées

## Alternatives écartées

- **Supabase complet** (Auth + RLS + supabase-js) : prévu au PRD, mais réécriture importante du template et dépendance forte au fournisseur
- **Prisma + BetterAuth** (template d'origine) : fonctionnel, mais RLS mal supporté, ce qui affaiblit la défense en profondeur du multi-tenant

## Amendement du 2026-12-05

Le point 3 (« Hébergement Postgres de production ») est tranché par l'**ADR 010** : PostgreSQL 16 intégré au déploiement Docker via Coolify sur le VPS de l'utilisateur (volume `pg-data`, sauvegarde quotidienne copiée vers un stockage S3 compatible). Les autres décisions de cet ADR sont inchangées.
