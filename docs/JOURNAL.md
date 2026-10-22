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

| 2026-10-22 | Phase 1 | Spec technique écrite pour Supabase / Next.js 14 ; `workspace_id` absent de `contact_tags` et `interactions`, emails non normalisés, RGPD réduit à un booléen | Spec réécrite pour l'ADR 001 (`docs/phases/phase-1-spec-technique.md`, 24 écarts listés en fin de document) ; version d'origine archivée dans `docs/reference/phase-1-spec-supabase-original.md`. Liens « à produire » du backlog levés | ✅ Clos |
| 2026-10-22 | Phase 1 | Le Score figure au vocabulaire mais dans aucun écran du PRD Phase 1 | Score affiché et modifiable sur la fiche contact (PRD Phase 1 §3.6 complété, tâche ajoutée à l'épic 1.1) | ✅ Clos |
| 2026-10-22 | Phase 1 | Origine d'un contact créé à la main et étape des contacts importés non définies | Origine « Saisie manuelle » (`manual_entry`) ; imports = première étape ; aucune étape → refus explicite. PRD Phase 1 §3.2 et §3.3 complétés, tâches ajoutées aux épics 1.6 et 1.3 | ✅ Clos |
| 2026-10-22 | Phase 1 | Une Activité par contact importé non tranchée (≈ 5000 lignes) | Oui : une Activité « création du contact » par contact importé, insérée par lot (PRD §3.2, tâche ajoutée à l'épic 1.3) | ✅ Clos |
| 2026-10-22 | Phase 1 | Rôles : le backlog écrit « admin » partout, le PRD central prévoit éditeur et lecture seule, aucune matrice | Matrice validée : viewer lecture seule ; editor écriture courante ; admin suppression de contacts et configuration (spec §4.1 et §6) | ✅ Clos |
| 2026-10-22 | Phase 1 | PRD central §8 : toute action sur un contact génère une Activité ; PRD Phase 1 §3.6 : 3 types seulement (changement de type et étiquettes exclus) | PRD Phase 1 suivi en Phase 1 ; types supplémentaires à ajouter par migration du CHECK avant la Phase 3 | 🟨 Ouvert |
| 2026-10-22 | Transverse | Design system et plan de tests de la Phase 1 produits par les agents `frontend` et `qa` | `docs/design/design-system.md` : proposition à valider par Medo (5 questions ouvertes). `docs/phases/phase-1-plan-de-tests.md` : 25 questions ouvertes en §9 | 🟨 Ouvert |

| 2026-10-22 | Transverse | Choix d'une base frontend : template « Studio Admin » (versions Next.js, TanStack Start, Base UI, React Aria) | ADR 002 : version Next.js 16 + Radix (`radix-nova`) + Biome, copiée puis élaguée. TanStack Start écarté (changerait le modèle Server Actions) | ✅ Clos |
| 2026-10-22 | Transverse | Règles écrites pour Next.js 15, `middleware`, TanStack Table v8, `ThemeProvider` maison, ESLint/Prettier | Mises à jour : Next.js 16, `proxy`, Table v9, `next-themes`, Biome, `@dnd-kit/react`, `pre-commit.sh` ; agent `frontend` recentré sur le template | ✅ Clos |
| 2026-10-22 | Transverse | Le template contient un Google Tag à l'identifiant de l'auteur, un `vercel.json` redirigeant vers son site et un `robots.txt` `ai-train=yes` | À retirer lors du portage (tâche ajoutée à l'épic 1.6) | 🟨 Ouvert |
| 2026-10-22 | Transverse | Dix décisions de portage (thème BLM, `cn`, Table v9, Husky, Papa Parse, pas de connexion Google en Phase 1, page d'arrivée `/contacts`, `reactCompiler`/`removeConsole`) | Validées, détail dans `docs/design/plan-portage-template.md` §8 | ✅ Clos |
| 2026-10-22 | Phase 1 | Le Kanban du template n'a pas d'alternative clavier ; son tableau trie, filtre et pagine côté client alors que la spec le veut côté serveur | Tâche d'alternative clavier ajoutée à l'épic 1.2 ; le tri, filtre et la pagination serveur restent à implémenter (spec §5) | 🟨 Ouvert |
| 2026-10-22 | Transverse | Brouillon de CI (`.github/workflows/ci.yml`) non testé, scripts npm inexistants ; le plan de tests (§8.2) place les tests unitaires avant les migrations, le brouillon après | À trancher et à valider quand le projet aura son `package.json` | 🟨 Ouvert |

| 2026-10-22 | Transverse | Les règles et l'ADR 002 annonçaient `next-themes` pour le thème (déduit de `package.json`) ; la lecture du code montre qu'il n'est utilisé que par `ui/sonner.tsx`, le thème étant géré par le store de préférences et `ThemeBootScript` | Règles, agent `frontend` et ADR 002 corrigés ; `next-themes` retiré des dépendances | ✅ Clos |
| 2026-10-22 | Transverse | `/init-mvp` : `npm install` plante avec npm 10.9.2 (bogue de résolution des dépendances peer, déclenché par Vitest ≥ 4) ; `shadcn` en dépendance runtime faisait remonter 7 alertes « high » | Installation faite avec npm 11 (`npx npm@11`), lockfile compatible `npm ci` sous npm 10 ; `shadcn` déplacé en dépendance de développement ; audit de production à 0. Ajouter ou changer une dépendance exige npm 11. 4 alertes modérées subsistent en développement (esbuild via `drizzle-kit`) | ✅ Clos |
| 2026-10-22 | Phase 1 | `/init-mvp` : coquille Next.js 16 portée depuis le template (pages d'attente `/contacts`, `/parcours`, `/parametres/etapes`, `/parametres/etiquettes`, `/connexion`, `/inscription`), schéma Drizzle écrit sans migration, CI alignée, `vitest.config.ts` | `type-check`, `build` et 8 tests passent ; Biome sans erreur (31 infos de tri de classes Tailwind). Rendu visuel non vérifié. Tâche « reprise du template » ✅ ; schéma 🟨 : références vers les tables BetterAuth (`organization`, `user`) à ajouter après `/setup-auth`, puis première migration via `/migrate-db` | 🟨 Ouvert |
| 2026-10-22 | Transverse | Décisions laissées par le portage : `proxy.disabled.ts` et presets d'origine conservés jusqu'à la validation de la palette par Medo ; composants `ui` inutilisés mais installables conservés ; raccourci de la palette ⌘J (template) au lieu de ⌘K ; `reactCompiler` non activé ; tri des classes Tailwind (31 infos Biome) ; CSP à écrire ; `favicon.ico` d'origine supprimé sans remplaçant | À trancher avec le propriétaire du projet | 🟨 Ouvert |

| 2026-10-22 | Transverse | `/setup-auth` : plan approuvé avec e-mail + mot de passe seulement, inscription pilotée par `AUTH_SIGNUP_ENABLED`, pas d'e-mails (ni vérification, ni mot de passe oublié, ni invitations), tests Vitest d'abord | Écart assumé avec `.claude/commands/setup-auth.md` (pages reset-password, contrainte Resend) : Resend et le mot de passe oublié arrivent avec la Phase 3. Mot de passe de 12 caractères minimum, limitation de débit stockée en base (10 connexions et 5 inscriptions par minute) | ✅ Clos |
| 2026-10-22 | Transverse | Provisionnement du workspace : le plan prévoyait un hook à la création de l'utilisateur et un appel à l'API BetterAuth, non atomique | Remplacé par `ensureWorkspace()` (appelé à la première requête authentifiée via `getWorkspaceContext()`) : organisation, membre `admin`, 5 étapes, 3 étiquettes et origine par défaut insérés **dans une seule transaction**, avec verrou consultatif par utilisateur. Évite un cycle d'imports (Biome) et la limite d'atomicité | ✅ Clos |
| 2026-10-22 | Phase 1 | `/setup-auth` : code d'authentification écrit (`auth.ts`, schéma généré, références des tables métier, provisionnement, contexte workspace, proxy, écrans) ; `type-check`, Biome et 22 tests purs passent | **Jamais exécuté** : Docker n'est pas démarré, donc ni migration, ni base, ni parcours inscription → connexion → déconnexion, ni test d'isolation. Tâches de l'épic 1.6 en 🟨 jusqu'à vérification | ✅ Clos (voir les lignes suivantes) |
| 2026-10-22 | Phase 1 | Le proxy redirige tout chemin non public vers `/connexion`, y compris `/api/*` hors `/api/auth` | À corriger à la création de `POST /api/contacts` : un appelant externe doit recevoir une réponse 401 JSON, pas une redirection HTML | 🟨 Ouvert |
| 2026-10-22 | Transverse | `next build` sans base écrit 4 lignes `workspace.context_failed` (les pages dynamiques appellent `getWorkspaceContext()` pendant la collecte) ; la CI aura Postgres | Sans conséquence fonctionnelle (échec sécurisé : `null`) ; à surveiller, éventuellement marquer les routes comme dynamiques explicitement | 🟨 Ouvert |

| 2026-10-22 | Phase 1 | Base PostgreSQL : Docker Desktop étant arrêté dans la session, le propriétaire utilise un serveur PostgreSQL 16.4 existant (127.0.0.1:5032) qui héberge 14 autres bases | Rôle dédié `blm` (non superutilisateur, sans droit de créer bases ni rôles) et bases `blm_dev` et `blm_test` créés avec le compte administrateur, qui n'est écrit dans aucun fichier du projet ; URL dans `.env` (ignoré par git). `docker-compose.yml` conservé mais non utilisé ici. Le mot de passe administrateur ayant été communiqué en conversation, il est à changer s'il est réutilisé | ✅ Clos |
| 2026-10-22 | Phase 1 | Migration `0000_init_phase_1` : la relecture du SQL généré a montré un paramètre lié `` dans deux contraintes CHECK de couleur (`tags`, `pipeline_stages`), invalide en PostgreSQL | Corrigé à la source (`sql.raw` sur la regex dans le schéma), migration régénérée avant toute application, puis appliquée sur `blm_dev` et `blm_test` : 14 tables, 8 CHECK, 18 clés étrangères dont 5 composites, 42 index. Rollback manuel : `drizzle/rollbacks/init_phase_1.sql` | ✅ Clos |
| 2026-10-22 | Phase 1 | Tests d'intégration (agent `qa`) : garde-fou qui refuse toute base non `*_test`, 40 tests d'isolation et de contraintes au niveau base, tests de `ensureWorkspace` (dont 5 appels simultanés) et de `getWorkspaceContext` | 95 tests verts, exécutés deux fois de suite, `blm_test` revenue à zéro. Limites : la session est simulée (pas de vrai `auth.api.getSession`), l'atomicité du provisionnement n'est testée que par un échec de clé étrangère, le test d'isolation des futures Server Actions reste à écrire avec l'épic 1.1 | ✅ Clos |
| 2026-10-22 | Phase 1 | Parcours réel : une inscription a eu lieu sur `blm_dev` (navigateur) | Vérifié en lecture seule : compte `credential` à mot de passe haché, 1 membre `admin`, 5 étapes, 3 étiquettes, origine « Saisie manuelle ». Connexion et déconnexion vérifiées à la main par le propriétaire du projet. Inscription fermée (`AUTH_SIGNUP_ENABLED` absente, `false`, `TRUE`, `1` ou vide) vérifiée par test automatisé : refus, aucun compte créé | ✅ Clos |

| 2026-10-22 | Phase 1 | L'écran d'inscription testait un code HTTP 403 pour « inscriptions fermées » (supposé) ; la mesure à l'exécution montre HTTP 400 avec le code `EMAIL_PASSWORD_SIGN_UP_DISABLED` ; la limitation de débit (429) et le 401 générique de connexion sont, eux, confirmés (10 tentatives passent, la 11e reçoit 429) | `auth-errors.ts` reconnaît le code BetterAuth ; tests ajoutés (`auth-signup.test.ts` : 7 tests sur les valeurs de la variable et la longueur du mot de passe ; `auth-errors.test.ts`). Suite complète : 108 tests verts | ✅ Clos |

*(Ajouter une nouvelle ligne à chaque écart constaté, dans l'ordre chronologique.)*

## Rappel des principes de méthode déjà actés

- **Développement phase-verrouillée** : une phase se termine complètement avant que la suivante ne démarre
- **Documentation avant code** : spécification technique + PRD avant toute implémentation
- **Vibecoding encadré** : l'agent de code (Claude Code ou autre) travaille à partir de ces documents, pas d'une description orale approximative — l'objectif est d'éliminer les zones d'ambiguïté qui le pousseraient à deviner
