# ADR 010 — Hébergement Docker via Coolify, base intégrée, démarrage et tâches planifiées

**Statut** : **Accepté** le 2026-12-05 (agent `architect` ; les 4 points de fin de document validés par l'utilisateur : petit lot invitations en V1, tâche d'envoi toutes les 5 minutes, copie des sauvegardes vers un stockage S3 compatible, adresse publique unique)
**Date** : 2026-12-05
**Remplace** : les hypothèses « Vercel » de l'ADR 008 §10 (déclencheurs du traitement de la file) et de l'ADR 009 §2-§3 et « Conséquences » (précision de l'horloge). **Tranche** le point 3 de l'ADR 001 (hébergement PostgreSQL de production). Ne modifie aucune autre décision : file `email_messages`, `SKIP LOCKED`, plafonds, idempotence, éligibilité, schéma.
**Référence** : projet `koti` de l'utilisateur, déjà déployé avec succès sur Coolify (même modèle : image autonome, Compose avec base, migrations au démarrage, administrateur initial par variables, tâche planifiée Coolify).

## Contexte

Décisions de l'utilisateur du 2026-12-05 : Vercel est abandonné ; l'utilisateur déploie **lui-même** avec **Docker via Coolify** sur son VPS ; la **base PostgreSQL est intégrée au déploiement** ; l'**inscription est fermée** pendant la bêta (premier administrateur créé par variables, puis invitations ; une variable rouvre l'inscription) ; l'adresse publique sera fournie plus tard ; V1 = MVP de test (bêta privée).

Existant relevé (2026-12-05) :
- `next.config.mjs` : en-têtes de sécurité sans CSP (`TODO`), pas de `output: "standalone"`, `serverExternalPackages` pour React Email et Resend. Pas de dossier `public/`.
- `package.json` : `start` = `next start --port 3090` ; `db:migrate` = `drizzle-kit migrate` (développement). Migrations SQL versionnées `drizzle/0000` à `0007` + `drizzle/meta/` + `drizzle/rollbacks/`.
- Aucun `src/instrumentation.ts`, aucun `Dockerfile`, aucune route de santé. `docker-compose.yml` = PostgreSQL local de développement seulement.
- Inscription : **déjà** pilotée par `AUTH_SIGNUP_ENABLED` (`src/lib/auth.ts` : `disableSignUp` si différent de `"true"` ; pages `/inscription` et `/connexion` adaptées ; test `src/lib/auth-signup.test.ts`).
- Workspace : créé par `ensureWorkspace()` à la première résolution du contexte (`workspace-context.ts`), jamais par un appel public.
- **Invitations** : la table `invitation` du plugin *organization* existe, mais **aucun parcours n'est codé** (ni écran « Équipe », ni envoi d'e-mail d'invitation, ni page d'acceptation). Voir point 1 à valider.
- File d'e-mails : route `GET /api/cron/email-dispatch` (`Bearer CRON_SECRET`, temps constant, exception exacte du proxy), `after()` dans `email-campaigns.ts` et `schedule-dispatch.ts`, GitHub Action `.github/workflows/email-dispatch.yml` toutes les 15 minutes (URL publique + secret GitHub).
- `clientIp()` (`rate-limit.ts`) lit le **premier** élément de `x-forwarded-for` si `TRUST_PROXY=1` ; limitation de débit BetterAuth et publique **stockée en base**.
- Proxy (`src/proxy.ts`) : tout `/api/*` sans cookie reçoit 401, sauf `/api/auth`, `/api/public/*`, `/api/webhooks/resend`, `/api/cron/email-dispatch`.

## Décision

### 1. Image Docker (`Dockerfile`, trois étapes, calquée sur koti)

- **`deps`** : `node:22-alpine` + `libc6-compat`, `npm ci` (cache npm monté). **`builder`** : `npm run build` avec `NEXT_TELEMETRY_DISABLED=1`. **`runner`** : `node:22-alpine`, `NODE_ENV=production`, `HOSTNAME=0.0.0.0`, **`PORT=3090`** (port interne, le même que `npm run dev` / `npm start` : un seul numéro à retenir), copie de `.next/standalone`, `.next/static` et **`drizzle/`** (migrations + `meta/`), **pas de `COPY public`** tant que le dossier n'existe pas (le créer vide dans le builder si besoin, pour que la ligne ne casse pas le jour où il apparaît).
- `next.config.mjs` : **`output: "standalone"`** ; démarrage `CMD ["node", "server.js"]`.
- **Non-root** : `USER node`, fichiers copiés `--chown=node:node`.
- **`HEALTHCHECK`** (`--interval=30s --timeout=5s --start-period=40s --retries=3`) : `node -e "fetch('http://127.0.0.1:3090/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"` (pas de `curl` dans l'image alpine).
- La compilation télécharge les polices `next/font/google` : le serveur de build Coolify doit avoir accès à Internet (c'est le cas par défaut).
- **`.dockerignore`** : `node_modules`, `.next`, `.git`, `.env`, `.env.*` (sauf `!.env.example`), `docs`, `e2e`, `test-results`, `playwright-report`, `*.tsbuildinfo`, `next-env.d.ts`, `.claude`, `CLAUDE*.md`, `.DS_Store`, `*.log`. Aucun secret n'entre dans le contexte de build.

### 2. Compose : base intégrée (`docker-compose.with-db.yml`) et test local (`docker-compose.local.yml`)

- **`db`** : `postgres:16-alpine`, `POSTGRES_USER: blm`, `POSTGRES_DB: blm`, `POSTGRES_PASSWORD: ${SERVICE_PASSWORD_POSTGRES}` (généré et conservé par Coolify), volume **`pg-data`** sur `/var/lib/postgresql/data`, volume **`pg-backups`** sur `/backups` (§7), `healthcheck` `pg_isready -U blm -d blm`, **aucun `ports:`** (la base n'est jamais exposée hors du réseau Docker).
- **`app`** : `build: .`, `restart: unless-stopped`, `depends_on: db: condition: service_healthy`, `DATABASE_URL: postgresql://blm:${SERVICE_PASSWORD_POSTGRES}@db:5432/blm`, variables du §9, `healthcheck` identique au `HEALTHCHECK` de l'image, `stop_grace_period: 30s` (laisse finir un `after()` en cours), journaux `json-file` bornés (`max-size: 10m`, `max-file: 5`). **Aucun `ports:`** : Traefik (Coolify) route vers le port 3090 du réseau interne.
- **`docker-compose.local.yml`** (surcouche de test de l'image, jamais utilisée par Coolify) : `docker compose -f docker-compose.with-db.yml -f docker-compose.local.yml up -d --build` ; mot de passe de base et secrets de test en clair, `ports: "3091:3090"` (3090 = développement, 3092 = E2E), `BETTER_AUTH_URL: http://localhost:3091`, `TRUST_PROXY: "0"`, `EMAIL_TRANSPORT: simulated`, variables `BOOTSTRAP_*` de test. Le `docker-compose.yml` actuel (base de développement seule) reste inchangé.

### 3. Migrations au démarrage

- **`src/instrumentation.ts`** : `register()` n'agit que si `process.env.NEXT_RUNTIME === "nodejs"` et délègue à **`src/instrumentation-node.ts`** (import dynamique : rien n'est analysé pour l'Edge). `onRequestError` journalise l'erreur avec le `digest`, la méthode et le chemin **sans paramètres de requête** (jamais d'e-mail, de jeton ni de corps), via `log()` de `src/lib/logger.ts`.
- **Ordre de `registerNode()`**, chaque étape bloquante :
  1. **Contrôle des variables** (`src/server/env-check.ts`, Zod) en production : `DATABASE_URL`, `BETTER_AUTH_SECRET` (≥ 32), `BETTER_AUTH_URL` (`https://`, sans barre finale), `PUBLIC_HASH_SECRET` (≥ 16), `UNSUBSCRIBE_SECRET` (≥ 32), `CRON_SECRET` (≥ 16) ; cohérence `EMAIL_TRANSPORT=resend` ⇒ `RESEND_API_KEY` et `EMAIL_FROM_ADDRESS`. Échec : message listant **les noms** des variables fautives (jamais leurs valeurs), puis arrêt.
  2. **Migrations** si `DB_MIGRATE_ON_START=1` : `migrate()` de `drizzle-orm/node-postgres/migrator` sur **`./drizzle`**, avec une connexion dédiée (`max: 1`) qui prend `pg_advisory_lock(<clé fixe « migrations »>)` avant et le relâche après (deux conteneurs qui démarrent ensemble se sérialisent). Journal `startup.migrations_applied`.
  3. **Administrateur initial** (§4).
- **Échec = le serveur ne démarre pas** : l'exception remonte de `register()`, le processus s'arrête, le conteneur n'est jamais « healthy ». Mieux vaut un déploiement en erreur qu'une application sur un schéma obsolète.
- **Cohérence avec « jamais `drizzle-kit push` »** : le démarrage n'applique **que** des fichiers SQL versionnés, déjà générés, relus et dotés d'un script de retour arrière via `/migrate-db` avant le commit. `drizzle-kit` n'est pas dans l'image d'exécution. En développement, rien ne change (`npm run db:migrate` à la main, `DB_MIGRATE_ON_START` absente).
- **Retour arrière** : sauvegarde (§7) avant tout déploiement qui contient une nouvelle migration ; en cas de problème, `drizzle/rollbacks/<migration>.sql` exécuté à la main dans le conteneur `db` (`psql`), puis redéploiement du commit précédent. Un déploiement Compose recrée les conteneurs : l'ancienne version n'est pas garantie de rester en ligne pendant un échec.

### 4. Premier administrateur et workspace, inscription fermée

**Administrateur initial** (`src/server/services/bootstrap-admin.ts`, appelé par `registerNode()`) :
- Variables : `BOOTSTRAP_ADMIN_EMAIL`, `BOOTSTRAP_ADMIN_PASSWORD`, `BOOTSTRAP_ADMIN_NAME` (défaut « Administrateur »), `BOOTSTRAP_WORKSPACE_NAME` (défaut « BLM Consulting »).
- Agit **seulement si la table `user` est vide**, sous `pg_advisory_lock(<clé fixe « bootstrap »>)` sur une connexion dédiée (contrôle et création sérialisés). Sinon : rien, journal `startup.bootstrap_skipped` et, si `BOOTSTRAP_ADMIN_PASSWORD` est encore présente, un avertissement « retirer la variable ».
- Création **par les primitives de BetterAuth** (pour un hachage identique à la connexion) : `const ctx = await auth.$context` → `ctx.password.hash()`, `ctx.internalAdapter.createUser({ email, name, emailVerified: true })`, `ctx.internalAdapter.linkAccount({ providerId: "credential", accountId: user.id, userId: user.id, password })` ; identifiant UUID par la configuration existante (`generateId: "uuid"`). **Indépendant de `AUTH_SIGNUP_ENABLED`** (ne passe pas par l'API publique d'inscription).
- Puis **`ensureWorkspace(user, { workspaceName })`** : workspace avec ses valeurs par défaut (Étapes, Étiquettes, Source) et rôle **admin**. Paramètre `workspaceName` **additif et facultatif** ; sans lui, le comportement actuel est inchangé.
- **Validation** : e-mail valide (normalisé en minuscules), mot de passe de **12 à 128 caractères** (mêmes bornes que `auth.ts`). Variables présentes, table vide, mais valeurs invalides : erreur explicite (noms des variables seulement) et **arrêt du démarrage**. Variables absentes et table vide : avertissement `startup.no_user` (personne ne peut se connecter, inscription fermée).
- **Idempotent** : deux démarrages ne créent jamais deux comptes ; un échec entre la création de l'utilisateur et celle du workspace est rattrapé par `ensureWorkspace` à la première connexion (comportement existant).
- **Journaux** : `startup.bootstrap_admin_created` avec `userId` et `workspaceId`, **jamais l'e-mail** (security.md §3). Le guide demande de retirer `BOOTSTRAP_ADMIN_PASSWORD` de Coolify après la première connexion.

**Inscription fermée** : on **garde la variable existante `AUTH_SIGNUP_ENABLED`** (pas de nouveau nom : code, tests, seed et Playwright l'utilisent déjà). Absente ou différente de `"true"` : la page `/inscription` affiche « Les inscriptions sont fermées », le lien est masqué sur `/connexion`, et **l'API BetterAuth `/api/auth/sign-up/email` refuse** (`disableSignUp`). Valeur Compose par défaut : `false`. Rouvrir = passer à `true` dans Coolify et redéployer. Le plugin *organization* et sa table `invitation` sont **conservés** ; le futur parcours d'invitation devra ouvrir une **exception étroite** (inscription acceptée seulement pour l'e-mail d'une invitation en attente et non expirée, rattachement au workspace invitant **au lieu** de `ensureWorkspace`), à concevoir avec son lot (point 1).

### 5. Traitement planifié : tâche planifiée Coolify (remplace la GitHub Action)

- **Tâche planifiée Coolify** (ressource → *Scheduled Tasks*), conteneur **`app`**, fréquence recommandée **`*/5 * * * *`**, commande (appel **interne**, sans passer par Internet ni Traefik) :
  ```
  node -e "fetch('http://127.0.0.1:3090/api/cron/email-dispatch',{headers:{Authorization:'Bearer '+process.env.CRON_SECRET}}).then(r=>{console.log(r.status);process.exit(r.ok?0:1)}).catch(()=>process.exit(1))"
  ```
  Toutes les 5 minutes : `dispatchEmails` est borné à 50 s, les exécutions ne se chevauchent pas en pratique et, si elles le faisaient, `SKIP LOCKED` et la réservation `FOR UPDATE` de `email_usage` empêchent tout double envoi (ADR 008 §7 et §10). La route, son secret, sa comparaison en temps constant et son exception du proxy **ne changent pas** ; `maxDuration` est sans effet sur un serveur Node (inoffensif, conservé).
- **`after()` reste valide** : en serveur Node autonome, le rappel s'exécute dans le même processus après la réponse. Il peut être interrompu par un redéploiement (`SIGTERM`) : la tâche planifiée reprend (lots `sending` remis en file au bout de 10 minutes avec la même clé d'idempotence, ADR 008 §10.1).
- **Impact ADR 008 §10** : le déclencheur 1 (Vercel Cron) et le déclencheur 3 (GitHub Action) sont remplacés par la tâche Coolify ; le déclencheur 2 (`after()`) est inchangé. **Impact ADR 009** : précision de l'horloge des Séquences ≈ **5 minutes** au lieu de 15 (un e-mail prévu à 9 h part entre 9 h et 9 h 05 environ, hors plafond atteint) ; aucune règle de calcul ne change.
- **`.github/workflows/email-dispatch.yml` est supprimé** (il exigerait une URL publique et un secret dupliqué dans GitHub pour un service rendu en interne). Supprimer aussi les secrets de dépôt `CRON_SECRET` et `APP_BASE_URL`. Les commentaires qui le citent (`route.ts`, `schedule-dispatch.ts`, `email-dispatch.ts`, `.env.example`) sont mis à jour. `ci.yml` est conservé (qualité, tests, build) ; il gagne une étape **`docker build`** sans publication pour détecter une image cassée avant le déploiement.

### 6. Réseau, proxy, sécurité HTTP, adresses publiques

- **Une seule adresse publique** (ex. `https://app.<domaine>`) pour l'application, les quiz publics (`/q/…`) et les liens de désinscription. Dans Coolify, le domaine du service `app` est saisi **avec le port interne** (`https://app.<domaine>:3090`, convention Coolify pour indiquer le port à Traefik) ; **`BETTER_AUTH_URL` = l'adresse sans port ni barre finale** (`https://app.<domaine>`) : elle sert aussi de base aux URL absolues (désinscription, logos, ADR 008 §16). Certificat Let's Encrypt géré par Coolify.
- **`TRUST_PROXY=1`** (valeur Compose par défaut) : seul Traefik parle à l'application. Changement : `clientIp()` lit le **dernier** élément de `x-forwarded-for` (celui ajouté par Traefik, non falsifiable par le client) au lieu du premier, valable tant qu'il y a **un seul** proxy devant l'application (pas de Cloudflare en mode proxy ; sinon nouvel ADR). La limitation de débit de BetterAuth lit le premier élément : le guide de déploiement fait vérifier que Traefik de Coolify **n'accepte pas** les `X-Forwarded-*` fournis par le client (pas de `forwardedHeaders.insecure`), recette par `curl -H "X-Forwarded-For: 1.2.3.4"`.
- **En-têtes** (`next.config.mjs`) : les quatre existants sont conservés ; ajout d'une **`Content-Security-Policy` statique** (sans nonce : un nonce forcerait le rendu dynamique de toutes les pages) :
  `default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'`, plus `upgrade-insecure-requests` en production et `'unsafe-eval'` dans `script-src` **en développement seulement**. `img-src https:` est voulu : l'aperçu d'un e-mail (iframe `srcdoc` sans script, qui hérite de la CSP) doit afficher les images externes. `frame-ancestors 'none'` + `X-Frame-Options: DENY` : **les quiz ne sont pas intégrables en iframe** sur un autre site en V1 (point 4). Vérification obligatoire sur le **rendu réel** de l'image locale (console du navigateur sans violation CSP : connexion, tableau de bord, éditeur d'e-mail, aperçu, quiz public, désinscription).
- **Webhook Resend** : URL publique `https://app.<domaine>/api/webhooks/resend` déclarée dans le tableau de bord Resend ; le `whsec_…` fourni par Resend est copié dans `RESEND_WEBHOOK_SECRET` (absent : 503, comportement existant). Aucun changement de code.
- **Sondes** (deux routes neuves, `GET` seulement, 405 sinon, `Cache-Control: no-store`, `runtime = "nodejs"`, `dynamic = "force-dynamic"`, aucune information dans la réponse) :
  - **`/api/health`** (vivant) : `{"status":"ok"}`, **sans base**. Utilisée par le `HEALTHCHECK` et Coolify : une base momentanément indisponible ne fait pas redémarrer l'application en boucle.
  - **`/api/ready`** (prête) : `SELECT 1` borné à 2 s → 200 `{"status":"ok"}` ou 503 `{"status":"unavailable"}` (erreur journalisée par son seul nom). Pour la vérification après déploiement et une éventuelle surveillance externe.
  - Les deux chemins **exacts** sont ajoutés à `EXACT_PUBLIC_API_PATHS` (`src/lib/auth-redirect.ts`) : sinon le proxy répond 401 et le conteneur ne devient jamais « healthy ».

### 7. Sauvegardes, restauration, journaux

- **Données** : tout est dans `pg-data` (y compris les logos, stockés en base). Le volume Docker n'est **pas** une sauvegarde.
- **Sauvegarde quotidienne** : si Coolify propose la sauvegarde planifiée pour la base de ce déploiement Compose, l'utiliser avec une destination S3 compatible hors VPS. Sinon (cas par défaut retenu), **tâche planifiée Coolify** sur le conteneur **`db`**, `0 3 * * *` :
  ```
  sh -c 'pg_dump -U blm -d blm -Fc -f /backups/blm-$(date +%F).dump && find /backups -name "blm-*.dump" -mtime +14 -delete'
  ```
  Rétention 14 jours dans `pg-backups`, **plus une copie hors du VPS** (point 3). Sauvegarde manuelle supplémentaire avant chaque déploiement contenant une migration.
- **Restauration** (documentée et **testée une fois avant l'ouverture de la bêta**) : arrêter `app`, puis dans `db` : `pg_restore -U blm -d blm --clean --if-exists /backups/<fichier>.dump`, redémarrer `app` (les migrations déjà appliquées sont ignorées ; celles plus récentes que la sauvegarde sont rejouées).
- **Secrets générés par Coolify** : à recopier dans un gestionnaire de mots de passe. Perdre `UNSUBSCRIBE_SECRET` invalide tous les liens de désinscription déjà envoyés ; perdre `SERVICE_PASSWORD_POSTGRES` rend la sauvegarde du volume inutilisable sans réinitialisation.
- **Journaux** : `log()` écrit une ligne JSON par événement sur la sortie standard, lue dans Coolify (*Logs*) ; rotation par le pilote `json-file` (§2). Aucun e-mail, nom, jeton ni corps de requête (règle inchangée).

### 8. Plusieurs instances

**V1 : une seule instance de `app`** (pas de réplique). La conception reste compatible avec plusieurs instances : file et Séquences par `FOR UPDATE SKIP LOCKED`, plafonds par `FOR UPDATE`, idempotence Resend, limitation de débit (BetterAuth et publique) **en base**, migrations et administrateur initial sous verrou consultatif. Ce qui resterait à traiter avant d'ajouter des répliques : le cache de données Next.js en mémoire (par instance), la tâche planifiée attachée à un conteneur précis, et la charge du pool de connexions (`pg` à 10 par instance). Pas de PgBouncer en V1 : le RLS de l'ADR 001 (`withWorkspace()` en transaction) n'aura pas de contrainte de pooling à contourner.

### 9. Variables d'environnement (Compose de production)

| Variable | Rôle | Source | Obligatoire |
|---|---|---|---|
| `NODE_ENV`, `PORT`, `HOSTNAME`, `NEXT_TELEMETRY_DISABLED` | exécution (`production`, `3090`, `0.0.0.0`, `1`) | fixées dans l'image | oui |
| `SERVICE_PASSWORD_POSTGRES` | mot de passe PostgreSQL | **généré par Coolify** | oui |
| `DATABASE_URL` | connexion à `db` | composée dans le Compose | oui |
| `DB_MIGRATE_ON_START` | `1` : migrations au démarrage | fixée à `1` dans le Compose | oui |
| `BETTER_AUTH_SECRET` | secret de session | **Coolify** (`SERVICE_HEX_64_BETTERAUTHSECRET`) | oui |
| `BETTER_AUTH_URL` | adresse publique `https://…` sans port ni `/` final | **à renseigner** | oui |
| `AUTH_SIGNUP_ENABLED` | `true` rouvre l'inscription | défaut `false` | non |
| `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD` | premier administrateur (mot de passe 12 à 128) | **à renseigner au 1er déploiement**, mot de passe **à retirer** ensuite | 1er déploiement |
| `BOOTSTRAP_ADMIN_NAME` / `BOOTSTRAP_WORKSPACE_NAME` | nom affiché, nom du workspace | à renseigner (défauts « Administrateur », « BLM Consulting ») | non |
| `PUBLIC_HASH_SECRET` | empreinte HMAC des IP | **Coolify** (`SERVICE_HEX_64_PUBLICHASHSECRET`) | oui |
| `TRUST_PROXY` | `1` derrière Traefik | défaut `1` dans le Compose | oui |
| `CRON_SECRET` | secret de la route de traitement | **Coolify** (`SERVICE_HEX_64_CRONSECRET`) | oui |
| `UNSUBSCRIBE_SECRET` | clé HMAC des liens de désinscription (ne jamais changer) | **Coolify** (`SERVICE_HEX_64_UNSUBSCRIBESECRET`) | oui |
| `EMAIL_TRANSPORT` | `simulated`, `allowlist` (bêta, avec `EMAIL_ALLOWLIST` ; amendement ADR 008 du 2026-12-10) ou `resend` | défaut `simulated` | non |
| `RESEND_API_KEY` | clé d'API Resend | à renseigner | si `resend` |
| `EMAIL_FROM_ADDRESS` | adresse d'envoi du domaine vérifié | à renseigner | si `resend` |
| `RESEND_WEBHOOK_SECRET` | `whsec_…` du webhook | à renseigner (tableau de bord Resend) | si `resend` (sinon webhook 503) |
| `EMAIL_DAILY_LIMIT_MAX` / `EMAIL_MONTHLY_LIMIT_MAX` | bornes des plafonds | défauts 500 / 10 000 | non |

Hors production : `POSTGRES_*`, `DATABASE_URL_TEST`, `EMAIL_ALLOWLIST` (développement et tests). `.env.example` est réorganisé en deux blocs (« développement local » / « production Coolify ») et ses mentions de Vercel et de la GitHub Action disparaissent.

## Alternatives écartées

- **Vercel (Hobby ou Pro)** : abandonné par l'utilisateur ; Hobby n'offre pas de cron fréquent (d'où la GitHub Action), et la base aurait été chez un tiers.
- **Base externe (Neon, Supabase, base Coolify séparée)** : un fournisseur ou une ressource de plus, une latence réseau, un pooling à concilier avec le RLS. La base intégrée au Compose est la plus simple pour la bêta ; passer à une base séparée ne change que `DATABASE_URL` (et retire `db` du Compose).
- **Migrations par une étape de pipeline ou un conteneur « migrate » séparé** : plus de pièces mobiles ; koti prouve que la migration au démarrage avec arrêt en cas d'échec fonctionne sur Coolify.
- **`drizzle-kit migrate` dans l'image** : ajoute l'outil de développement (et ses dépendances signalées par `npm audit`) à l'image d'exécution.
- **Conserver la GitHub Action** : dépend d'une URL publique, d'un secret dupliqué et de la ponctualité de GitHub (retards de plusieurs minutes) pour un appel que le serveur peut se faire à lui-même.
- **Nouvelle variable `SIGNUP_ENABLED`** : `AUTH_SIGNUP_ENABLED` existe et fait déjà exactement cela.
- **CSP à nonce** : forcerait le rendu dynamique de toutes les pages ; à reconsidérer à la revente.
- **Plusieurs instances dès la V1** : inutile pour 3 utilisateurs et quelques centaines d'e-mails par jour.

## Conséquences

- Une image unique, reproductible et testable en local (`docker-compose.local.yml`) avant tout déploiement ; plus aucune dépendance à Vercel ni à GitHub pour le fonctionnement.
- L'utilisateur devient responsable de l'exploitation : sauvegardes, mises à jour du VPS, renouvellement des secrets, surveillance. Le guide `docs/DEPLOIEMENT_COOLIFY.md` est la procédure de référence.
- Un déploiement qui contient une migration est un moment à risque (recréation des conteneurs) : sauvegarde manuelle avant, script de retour arrière prêt (`/migrate-db`).
- Le `POSTGRES_USER` du Compose est superutilisateur : avant d'activer le RLS (ADR 001), créer un rôle applicatif non-superutilisateur (migration dédiée) et y faire pointer `DATABASE_URL`.
- `/deploy-checklist` doit ajouter : image construite localement et « healthy », `/api/ready` à 200, tâches planifiées Coolify créées (envoi, sauvegarde), restauration testée, variables du §9 renseignées, `BOOTSTRAP_ADMIN_PASSWORD` retiré après la première connexion.
- Aucune migration de schéma n'est nécessaire pour cet ADR.

## Fichiers que l'agent `devops` devra créer ou modifier

**Créer**
1. `Dockerfile` (§1)
2. `.dockerignore` (§1)
3. `docker-compose.with-db.yml` (§2, §9)
4. `docker-compose.local.yml` (§2)
5. `src/instrumentation.ts` et `src/instrumentation-node.ts` (§3)
6. `src/server/env-check.ts` + `src/server/env-check.test.ts` (§3.1)
7. `src/server/db-migrate-on-start.ts` (migrateur programmatique sous verrou consultatif, §3.2)
8. `src/server/services/bootstrap-admin.ts` + `src/server/services/bootstrap-admin.test.ts` (§4)
9. `src/app/api/health/route.ts` + `route.test.ts`, `src/app/api/ready/route.ts` + `route.test.ts` (§6)
10. `docs/DEPLOIEMENT_COOLIFY.md` : guide pas à pas (ressource Compose, domaine `https://…:3090`, variables, premier déploiement et premier administrateur, retrait du mot de passe, tâche planifiée d'envoi, tâche de sauvegarde et copie hors VPS, restauration, webhook Resend, vérification `TRUST_PROXY`, mise à jour, retour arrière)

**Modifier**
11. `next.config.mjs` : `output: "standalone"`, CSP (§6)
12. `src/lib/auth-redirect.ts` + `src/lib/auth-redirect.test.ts` : exceptions exactes `/api/health` et `/api/ready`
13. `src/server/services/rate-limit.ts` (+ son test) : `clientIp()` lit le dernier élément de `x-forwarded-for`
14. `src/server/services/provision-workspace.ts` (+ test) : option `workspaceName` additive de `ensureWorkspace`
15. `.env.example` (§9) ; commentaires de `src/app/api/cron/email-dispatch/route.ts`, `src/server/email/schedule-dispatch.ts`, `src/server/services/email-dispatch.ts` (GitHub Action → tâche Coolify)
16. `.github/workflows/email-dispatch.yml` : **supprimer** ; `.github/workflows/ci.yml` : étape `docker build` sans publication
17. `.claude/commands/deploy-checklist.md` : points Coolify (voir « Conséquences »)
18. Garde d'inscription : **aucun changement de code** (`AUTH_SIGNUP_ENABLED` existant) ; vérifier que `src/lib/auth-signup.test.ts` couvre « variable absente ⇒ API d'inscription refusée » et la complète sinon

**Tests attendus** : administrateur initial (table vide ⇒ utilisateur + compte + workspace admin ; second appel ⇒ rien ; utilisateurs existants ⇒ rien ; mot de passe de 11 caractères ⇒ erreur ; aucun e-mail dans les journaux) ; contrôle des variables (manquante, trop courte, `resend` incomplet) ; `/api/health` et `/api/ready` (200, 503 base injoignable, 405, `no-store`, accessibles sans cookie) ; `clientIp()` (dernier élément, `TRUST_PROXY` absent ⇒ `local`) ; en-tête CSP présent. **Recette manuelle** sur l'image locale : « healthy », connexion de l'administrateur initial, inscription refusée (page et `POST /api/auth/sign-up/email`), route de traitement 401 sans secret et 200 avec, aucune violation CSP dans la console, sauvegarde puis restauration.

## Points à valider par l'utilisateur (recommandation entre parenthèses)

1. **Invitations** : le parcours n'existe pas encore (ni écran « Équipe », ni e-mail d'invitation, ni page d'acceptation), et l'inscription fermée empêche aujourd'hui toute personne invitée de créer son compte. (Recommandé : ouvrir la bêta avec le seul compte de Medo, et faire ajouter par l'agent `product` un petit lot « Équipe et invitations » avant d'y faire entrer l'équipe ; écart à consigner au Journal par `product`.)
2. **Fréquence de la tâche planifiée d'envoi** : (toutes les 5 minutes) ou toutes les minutes pour une horloge de Séquences plus précise.
3. **Copie des sauvegardes hors du VPS** : (stockage S3 compatible, ex. Backblaze B2 ou Scaleway, environ 1 € par mois) ou téléchargement manuel hebdomadaire ; sans copie externe, la perte du VPS fait perdre les données.
4. **Adresse unique et quiz non intégrables** : une seule adresse publique pour l'application, les quiz et la désinscription ; les quiz ne peuvent pas être affichés en iframe sur un autre site en V1 (oui ; l'intégration en iframe se rouvrira par une exception `frame-ancestors` limitée à `/q/*`).
