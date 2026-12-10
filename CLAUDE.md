# CLAUDE.md — Contexte du projet

> Ce fichier est la **source unique de vérité**. Chaque session Claude Code doit commencer par :
> **"Lis CLAUDE.md et les fichiers dans .claude/ pour te rappeler le contexte du projet."**

## 1. Qu'est-ce que ce projet ?

- **Nom du produit** : Plateforme BLM Consulting (nom commercial à définir)
- **Une phrase** : Plateforme tout-en-un pour coachs et formateurs — CRM, capture de leads, emailing, rendez-vous, formations, réseaux sociaux et blog, organisés autour du contact.
- **Cible** : Medo (coach, BLM Consulting) et son équipe de 2-3 personnes ; à terme, revente à d'autres coachs et formateurs indépendants (SaaS multi-tenant)
- **Statut** : `développement` — CRM, Quiz (2.1, 2.5 lot 1) et E-mailing (Campagnes, Modèles, Statistiques, RGPD, Séquences 3.1a) codés et testés ; épics 2.2 et 2.4 mis de côté (backlog V2/V3) ; stack actée (ADR 001)
- **Version active** : **V1 — MVP de test** (bêta privée), lot en cours **« Mise en bêta »** (déploiement Docker via Coolify sur le VPS de l'utilisateur, ADR 010). Historique par phases (1 à 3) : voir `docs/TASKS.md` et `docs/JOURNAL.md`

## 2. Documents du projet

| Fichier           | Rôle                                                                                        | Fréquence de modification        |
| ----------------- | ------------------------------------------------------------------------------------------- | -------------------------------- |
| `docs/PRD.md`     | Vision, architecture, contrats entre modules, vocabulaire officiel (§7)                     | Rare — changement de fond validé |
| `docs/ROADMAP.md` | Les versions (V1, V2, V3+) et l'horizon des 7 modules, au niveau épic                       | Occasionnelle                    |
| `docs/TASKS.md`   | Backlog **de la version active** et backlog V2 (statut ⬜ 🟨 ✅ 🔁) ; historique des phases | Fréquente                        |
| `docs/JOURNAL.md` | Méthode documentaire + journal de bord de tout écart                                        | À chaque écart                   |
| `docs/phases/`    | PRD et spécification technique par phase ; backlogs archivés des phases closes              | Par phase                        |
| `docs/adr/`       | Décisions d'architecture (agent `architect`)                                                | À chaque décision                |
| `docs/design/`    | Design system — **à produire avant le premier écran**                                       | Rare                             |
| `docs/reference/` | Documents historiques, non normatifs                                                        | Jamais                           |

**Règle du journal** : on ne modifie jamais silencieusement un document validé. Tout écart, oubli ou
amélioration est d'abord consigné dans `docs/JOURNAL.md`, puis le document concerné est mis à jour
(statut 🔁 dans le backlog plutôt qu'un retour silencieux à ⬜).

## 3. Règles non négociables (issues de `docs/PRD.md`)

- **Multi-tenant dès le premier jour** : toute table métier porte un `workspaceId` — aucune exception.
  Toute requête est filtrée par le workspace de l'utilisateur (voir `.claude/rules/security.md`)
- **Le contact est la colonne vertébrale** : tout module de capture écrit dans la même table `contacts`
  via le même contrat (`POST /api/contacts`, upsert par email)
- **Toute action sur un contact génère une Activité** dans son historique (changement d'étape, tag, RDV, achat…)
- **Interface 100 % en français**, structure prête pour l'i18n ; vocabulaire officiel : `docs/PRD.md` §7
  (ne jamais introduire de terme concurrent)
- **RGPD** : consentement explicite tracé, désinscription possible à tout moment
- Les « contacts » ne sont **pas** des utilisateurs de la plateforme — ce sont des données gérées

## 4. Stack technique

| Couche          | Techno                                                                                                                                             | Statut                                                                |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Frontend        | Next.js 16 (App Router, React 19), TypeScript strict, Tailwind CSS v4, shadcn/ui `radix-nova` — base : template « Studio Admin » (version Next.js) | Acté — `docs/adr/002-base-frontend.md`                                |
| Backend         | Server Actions + routes API (contrat `POST /api/contacts`), Zod                                                                                    | Acté                                                                  |
| Base de données | PostgreSQL (Docker en local) + **Drizzle ORM**                                                                                                     | Acté — `docs/adr/001-stack-auth-donnees.md`                           |
| Auth            | **BetterAuth** (plugin _organization_ = workspace)                                                                                                 | Acté (ADR 001) — en place (inscription fermée en production, ADR 010) |
| Emails          | Resend + React Email                                                                                                                               | Phase 3                                                               |
| Paiements       | Stripe                                                                                                                                             | Phase 6 / revente                                                     |
| Lint / format   | Biome (pas d'ESLint ni de Prettier)                                                                                                                | Acté (ADR 002)                                                        |
| Tests           | Vitest (unitaires) + Playwright (E2E)                                                                                                              | Acté                                                                  |
| CI/CD           | GitHub Actions (CI) ; hébergement **Docker via Coolify** sur le VPS de l'utilisateur, déployé par lui-même (remplace Vercel)                       | Décidé le 2026-12-05 — ADR 010                                        |

Changer une brique = éditer `.claude/rules/` correspondant, pas réécrire le projet.
Décisions de l'ADR 001 : filtre `workspaceId` applicatif dès l'épic 1.6 puis RLS PostgreSQL ; identifiants UUID partout ;
Postgres de production : intégré au déploiement Docker via Coolify sur le VPS de l'utilisateur (ADR 010).

## 5. Le workflow

Développement **par versions livrables** (décision de l'utilisateur du 2026-12-05, remplace la règle « phase-verrouillée ») :
**V1 = MVP de test** (bêta privée : CRM, Quiz, E-mailing, mise en ligne), puis **V2 = version suffisante**, puis les versions
suivantes, guidées par les retours des testeurs. Une version traverse plusieurs modules par tranches fines ; son périmètre
est **figé** : toute idée nouvelle va au backlog de la version suivante, sauf si elle bloque le test. Les 7 modules de
`docs/ROADMAP.md` restent l'horizon du produit. **Documentation avant code** : PRD + spec technique avant toute implémentation.

**QA par lot** : l'agent `qa` intervient **une fois par lot** (ensemble cohérent de tâches livrées ensemble), et non après
chaque sous-tâche ; Claude rejoue la vérification complète (types, Biome, Vitest, build, Playwright) avant **chaque** commit.

**Une seule suite complète par agent de vérification** (décision du 2026-12-10) : les agents qui codent (`backend`,
`frontend`, `devops`) ne lancent que les types, Biome et les tests de leurs fichiers ; la suite complète tourne une fois
par l'agent `qa` et une fois par Claude. **Consignes dimensionnées** : chaque tâche confiée à un agent vise 1 à 2 heures ;
un agent ne laisse jamais une commande en attente indéfinie et arrête serveurs et piles de test avant son rapport.
Détail dans le bloc « Vérification ciblée et durée maîtrisée » des agents (`.claude/agents/`).

| #   | Étape               | Déclencheur                                        | Sortie                                                                              |
| --- | ------------------- | -------------------------------------------------- | ----------------------------------------------------------------------------------- |
| 00  | **Docs de version** | agent `product`                                    | `docs/ROADMAP.md` (versions), backlog dans `docs/TASKS.md`, PRD de module si besoin |
| 01  | **Architecture**    | agent `architect`                                  | ADR dans `docs/adr/`, schéma décrit, spec technique du module dans `docs/phases/`   |
| 02  | **Init**            | `/init-mvp`                                        | Structure projet (une seule fois)                                                   |
| 03  | **Auth**            | `/setup-auth`                                      | Login, register, proxy (ex-middleware Next.js 16), création du workspace            |
| 04  | **Épics**           | `/new-feature [épic]` (piloté par `docs/TASKS.md`) | Épic complet : UI + API + tests                                                     |
| 05  | **QA**              | agent `qa`                                         | Tests + vérification des critères d'acceptation                                     |
| 06  | **Déploiement**     | `/deploy-checklist production`                     | Checklist + CI/CD validés                                                           |

Ordre de la Phase 1 : épic **1.6 Fondations techniques** en premier, puis 1.1 et 1.2 (faits), puis **1.3 → 1.4 → 1.5**, puis le re-habillage (Journal du 27/10/2026).
Mode plan systématique pour les épics touchant la sécurité (isolation multi-tenant, authentification).

**Règle d'or** : `docs/TASKS.md` est la todo-list vivante. Toute tâche codée y est cochée. Une tâche absente
n'est pas codée sans être d'abord ajoutée (et signalée) — et consignée dans `docs/JOURNAL.md` si elle révèle un oubli.

**Règle commit** : après chaque tâche cochée, chaque épic terminé, ou chaque phase complétée,
Claude propose automatiquement un commit via `/commit-ready` (message + fichiers + confirmation obligatoire).
Ne jamais attendre que l'utilisateur le demande — c'est une préférence explicite (voir `CLAUDE.local.md`).

## 6. Les agents (voir `.claude/agents/`)

- **product** — PRD et backlog de phase à partir de `docs/PRD.md` et `docs/ROADMAP.md`. Ne code jamais.
- **architect** — schéma de données, ADR, spec technique. Bloque les autres tant qu'il n'a pas validé.
- **backend** — API, services, auth, intégrations.
- **frontend** — UI, composants, pages, accessibilité.
- **devops** — CI/CD, déploiement, infra.
- **qa** — tests, revue de code, critères d'acceptation.

## 7. Conventions (voir `.claude/rules/`)

- `code-style.md` — formatage, nommage
- `testing.md` — comment écrire les tests
- `api-conventions.md` — endpoints, gestion d'erreurs, Server Actions
- `security.md` — session, appartenance au workspace, validation Zod, secrets (vérifié par `qa`)

## 8. Design

Aucun écran avant `docs/design/design-system.md` (palette de marque, typographie, grille, références :
Linear, Attio, Notion). Interdits : dégradés violet-bleu génériques, icônes dans des cercles pastel,
cards identiques à ombre uniforme, emoji comme icônes, disposition « hero centré + 3 colonnes ».
Base de l'interface : template « Studio Admin » (ADR 002) ; inventaire garder / adapter / supprimer et ordre de portage dans
`docs/design/plan-portage-template.md`. Pas de couleur arbitraire (hex, rgb, oklch) dans les composants : tokens sémantiques du thème.
Ne jamais valider un écran sur la seule lecture du code : regarder le rendu réel.

## 9. Skills toujours actifs (voir `.claude/skills/`)

- `typescript-strict`, `drizzle-patterns`, `error-handling` (`stripe-patterns` : à partir de la Phase 6)

## 10. Garde-fous (voir `.claude/hooks/`)

- `pre-commit.sh` — lint + types + format avant chaque commit
- `pre-tool-call.sh` — bloque (exit 2) `drizzle-kit push`, `docker compose down -v`, `rm -rf /`, `git push --force` partout
  où ils sont exécutés, et `DROP TABLE`, `DELETE FROM`, `TRUNCATE` quand ils sont envoyés à une base (psql, drizzle-kit,
  script inline) ; le texte d'un fichier écrit (`cat > fichier <<EOF`) n'est plus bloqué. Cas de test :
  `bash .claude/hooks/test-pre-tool-call.sh` (révision du 2026-12-10)
- `dependency-guard.sh` — bloque les paquets problématiques et demande confirmation pour les alternatives lourdes
- `post-tool-call.sh` — rappels contextuels après création de fichiers clés

## 11. Ce que Claude ne doit JAMAIS faire

- Committer sans confirmation explicite (voir `/commit-ready`)
- Coder une tâche absente de `docs/TASKS.md` sans le signaler
- Étendre le périmètre figé d'une version en cours sans l'accord de l'utilisateur (l'idée va au backlog de la version suivante)
- Créer une table métier sans `workspaceId`, ou une requête sans filtre de workspace
- Improviser une décision d'architecture sans passer par l'agent `architect`
- Modifier `docs/PRD.md` sans demande explicite de l'utilisateur ni entrée dans `docs/JOURNAL.md`
- Modifier le schéma en base ou lancer une migration sans passer par `/migrate-db` (plan + confirmation + rollback)
- Installer une dépendance bloquée par `dependency-guard` sans l'accord explicite de l'utilisateur
