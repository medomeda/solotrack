# Déploiement sur Coolify — bêta privée (V1)

Référence technique : `docs/adr/010-hebergement-coolify.md`. Ce guide est la procédure à suivre pas à pas.

Le déploiement utilise **un seul fichier Compose**, `docker-compose.with-db.yml`, avec deux services :

- **`app`** : l'application (image construite depuis le `Dockerfile` du dépôt, port interne **3090**) ;
- **`db`** : PostgreSQL 16, **jamais exposé sur Internet**, données dans le volume `pg-data`, sauvegardes dans `pg-backups`.

Au démarrage, l'application : (1) vérifie ses variables, (2) applique les migrations de la base (`drizzle/`),
(3) crée le **premier administrateur** et son workspace si aucun compte n'existe. Si l'une de ces étapes échoue, le
conteneur s'arrête et le déploiement est signalé en erreur (rien ne tourne sur un schéma obsolète).
L'**inscription est fermée** : personne ne peut créer de compte sans que vous l'ayez décidé (section 10).

---

## 1. Prérequis

- Coolify installé sur le VPS, serveur « localhost » validé (comme pour KOTI).
- Un sous-domaine pour l'application, par exemple `app.mondomaine.fr`, avec un enregistrement DNS **A** vers l'IP du VPS
  (et **AAAA** si le VPS a une IPv6). Ports **80** et **443** ouverts.
  **Pas de proxy Cloudflare (nuage orange)** devant ce sous-domaine : l'application lit l'adresse IP des visiteurs en
  supposant un seul proxy (Traefik de Coolify). Nuage gris (« DNS only ») si le domaine est chez Cloudflare.
- Le dépôt GitHub du projet accessible par Coolify (GitHub App ou clé de déploiement), branche `main`.
  Fichiers nécessaires, déjà dans le dépôt : `Dockerfile`, `.dockerignore`, `docker-compose.with-db.yml`.
- Un gestionnaire de mots de passe pour y recopier les secrets générés (section 4).
- Pour la copie des sauvegardes hors du VPS : un compte de stockage **S3 compatible** (Backblaze B2, Scaleway Object
  Storage, OVH, Cloudflare R2…), environ 1 € par mois (section 8).

Ce qui **n'est pas** à faire : rien sur Vercel, aucune GitHub Action à configurer (l'envoi planifié est une tâche
Coolify, section 7). Si les secrets de dépôt GitHub `CRON_SECRET` et `APP_BASE_URL` existent encore, supprimez-les
(*Settings → Secrets and variables → Actions*).

## 2. Créer la ressource

1. **Projet → Environment → + New → Private Repository (with GitHub App)**, choisir le dépôt, branche `main`.
2. **Build Pack : Docker Compose**.
3. **Base Directory** : `/` — **Docker Compose Location** : `/docker-compose.with-db.yml`.
4. Enregistrer : Coolify lit le fichier, crée les deux services (`app`, `db`) et les variables (section 4).

> Ne choisissez **pas** `docker-compose.yml` : ce fichier ne sert qu'à la base de développement locale.
> `docker-compose.local.yml` ne sert qu'au test de l'image sur votre poste (section 14).

## 3. Domaine

Onglet **General → Domains**, ligne du service **app** (laisser `db` sans domaine) :

```
https://app.mondomaine.fr:3090
```

Le `:3090` indique à Traefik le **port interne** du conteneur ; le public passe bien par le 443, en HTTPS
(certificat Let's Encrypt automatique). Le HTTPS est **obligatoire** : les cookies de session sont marqués `Secure`.

Cette adresse unique sert à tout : application, quiz publics (`/q/…`), liens de désinscription des e-mails, webhook Resend.

## 4. Variables d'environnement

Onglet **Environment Variables** de la ressource.

### 4.1 Générées par Coolify — ne pas modifier, mais **recopier dans votre gestionnaire de mots de passe**

| Variable Coolify | Devient | Rôle | Attention |
|---|---|---|---|
| `SERVICE_PASSWORD_POSTGRES` | mot de passe de la base | connexion `app` → `db` | le perdre rend une sauvegarde du volume inutilisable sans réinitialisation |
| `SERVICE_HEX_64_BETTERAUTHSECRET` | `BETTER_AUTH_SECRET` | signe les sessions | le changer déconnecte tout le monde |
| `SERVICE_HEX_64_PUBLICHASHSECRET` | `PUBLIC_HASH_SECRET` | empreinte des IP (limitation de débit des pages publiques) | — |
| `SERVICE_HEX_64_CRONSECRET` | `CRON_SECRET` | protège la route d'envoi planifié | — |
| `SERVICE_HEX_64_UNSUBSCRIBESECRET` | `UNSUBSCRIBE_SECRET` | signe les liens de désinscription | **ne jamais le changer** : tous les liens déjà envoyés deviendraient invalides |

### 4.2 À renseigner

| Variable | Exemple | Quand | Rôle |
|---|---|---|---|
| `BETTER_AUTH_URL` | `https://app.mondomaine.fr` | **toujours** | Adresse publique, **sans `:3090` et sans `/` final**. Sert aux sessions, aux liens des e-mails (désinscription, logos) et aux quiz. Le conteneur refuse de démarrer si elle est absente ou en `http://`. |
| `BOOTSTRAP_ADMIN_EMAIL` | `medo@mondomaine.fr` | **1er déploiement** | Adresse du premier administrateur. |
| `BOOTSTRAP_ADMIN_PASSWORD` | *(12 à 128 caractères)* | **1er déploiement**, puis **à supprimer** | Mot de passe initial. Utilisé seulement si la base ne contient **aucun** compte. |
| `BOOTSTRAP_ADMIN_NAME` | `Medo` | facultatif | Nom affiché (défaut « Administrateur »). |
| `BOOTSTRAP_WORKSPACE_NAME` | `BLM Consulting` | facultatif | Nom du workspace créé (défaut « BLM Consulting »). |
| `EMAIL_TRANSPORT` | `simulated`, puis `allowlist`, puis `resend` | voir section 9 | `simulated` : aucun e-mail ne part (aperçu en base). `allowlist` (bêta) : envoi réel **seulement** aux adresses de `EMAIL_ALLOWLIST`, les autres restent simulées ; un avertissement `startup.email_allowlist_mode` apparaît dans les journaux à chaque démarrage. `resend` : envoi réel à tous les destinataires. |
| `EMAIL_ALLOWLIST` | `vous@exemple.fr,@impulsiondigitale.net` | si `allowlist` | Adresses exactes ou `@domaine`, séparées par des virgules. Obligatoire dans ce mode (sinon le conteneur ne démarre pas). |
| `RESEND_API_KEY` | `re_…` | si `allowlist` ou `resend` | Clé d'API Resend « envoi seulement ». |
| `EMAIL_FROM_ADDRESS` | `envoi@mail.mondomaine.fr` | si `allowlist` ou `resend` | Adresse d'envoi sur le domaine vérifié chez Resend. |
| `RESEND_WEBHOOK_SECRET` | `whsec_…` | si `allowlist` ou `resend` | Secret de signature du webhook (section 9.3). Absent : le webhook répond 503. |

### 4.3 Déjà réglées par défaut dans le Compose (modifiables)

| Variable | Défaut | Rôle |
|---|---|---|
| `AUTH_SIGNUP_ENABLED` | `false` | Inscription fermée. `true` la rouvre (section 10). |
| `TRUST_PROXY` | `1` | L'IP du visiteur est lue dans l'en-tête ajouté par Traefik (limitation de débit). |
| `EMAIL_DAILY_LIMIT_MAX` / `EMAIL_MONTHLY_LIMIT_MAX` | vides (500 / 10 000) | Bornes de la plateforme sur les plafonds d'envoi ; à aligner sur votre plan Resend. |
| `DB_MIGRATE_ON_START` | `1` (fixé dans le fichier) | Migrations au démarrage. |
| `DATABASE_URL` | composée dans le fichier | Connexion à `db`. Ne pas la saisir. |

Fixées dans l'image (rien à saisir) : `NODE_ENV=production`, `PORT=3090`, `HOSTNAME=0.0.0.0`,
`NEXT_TELEMETRY_DISABLED=1`, `APP_STARTUP_CHECKS=1`.

Si le conteneur refuse de démarrer à cause d'une variable, les **Runtime Logs** affichent une ligne
`startup.failed` avec **le nom** des variables fautives (jamais leur valeur).

## 5. Premier déploiement et vérifications

1. **Deploy**, puis suivre **Deployment Logs** (compilation : 3 à 6 minutes ; elle télécharge les polices, le serveur
   doit avoir accès à Internet, ce qui est le cas par défaut).
2. Dans **Runtime Logs** du service `app`, vous devez voir, dans l'ordre :
   `startup.env_checked`, `startup.migrations_applied`, `startup.bootstrap_admin_created` (avec un `userId` et un
   `workspaceId`, **jamais** l'e-mail). Au déploiement suivant : `startup.bootstrap_skipped`.
3. Le service `app` doit passer **healthy** (sonde `/api/health`, premier contrôle après 40 s).
4. Ouvrir dans le navigateur :
   - `https://app.mondomaine.fr/api/health` → `{"status":"ok"}` (l'application tourne) ;
   - `https://app.mondomaine.fr/api/ready` → `{"status":"ok"}` (l'application joint la base). `503` : voir section 13.

## 6. Première connexion de l'administrateur, puis retrait du mot de passe

1. Ouvrir `https://app.mondomaine.fr/connexion` et se connecter avec `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD`.
   Le tableau de bord du workspace s'affiche (étapes, étiquettes et origine par défaut déjà créées).
2. **Supprimer `BOOTSTRAP_ADMIN_PASSWORD`** dans *Environment Variables* (et `BOOTSTRAP_ADMIN_EMAIL` si vous voulez),
   puis **Redeploy**. Tant qu'il reste présent, chaque démarrage écrit l'avertissement
   `startup.bootstrap_password_still_set` dans les journaux. Le compte, lui, n'est jamais recréé ni modifié : la variable
   n'est lue que si la base ne contient aucun compte.
3. Vérifier que l'inscription est fermée : `https://app.mondomaine.fr/inscription` affiche « Les inscriptions sont
   fermées » et le lien n'apparaît pas sur la page de connexion.

> Changement du mot de passe : l'écran « mot de passe oublié / changer mon mot de passe » arrive avec le lot B.3.
> D'ici là, gardez le mot de passe initial dans votre gestionnaire de mots de passe.

## 7. Tâche planifiée d'envoi des e-mails (obligatoire)

Les Campagnes partent juste après « Envoyer », mais la **reprise** (nouvelle tentative, étalement au lendemain quand
le plafond est atteint) et **les Séquences** (e-mails programmés à J+2, J+5…) dépendent d'un appel régulier à la file
d'envoi. Sans cette tâche, des e-mails restent en attente indéfiniment.

**Ressource → Scheduled Tasks → Add** :

- **Name** : `envoi-emails`
- **Container** : `app`
- **Frequency** : `*/5 * * * *` (toutes les 5 minutes)
- **Command** (appel interne au conteneur, sans passer par Internet) :
  ```
  node -e "fetch('http://127.0.0.1:3090/api/cron/email-dispatch',{headers:{Authorization:'Bearer '+process.env.CRON_SECRET}}).then(r=>{console.log(r.status);process.exit(r.ok?0:1)}).catch(()=>process.exit(1))"
  ```

Vérification : dans l'historique de la tâche, chaque exécution affiche `200`. `401` = `CRON_SECRET` absent ou modifié.
Une exécution dure au plus 50 secondes ; deux exécutions qui se chevaucheraient n'envoient jamais deux fois le même
e-mail. Conséquence pour les Séquences : un e-mail prévu à 9 h part entre 9 h et 9 h 05 environ.

## 8. Sauvegardes, copie hors du VPS et restauration

Toutes les données (contacts, e-mails, quiz, logos) sont dans le volume `pg-data`. **Le volume n'est pas une
sauvegarde** : s'il est supprimé (suppression de la ressource) ou si le VPS est perdu, tout est perdu.

### 8.1 Sauvegarde quotidienne

**Si Coolify propose la sauvegarde planifiée pour la base de ce déploiement Compose** (onglet *Backups* du service `db`) :
l'activer, fréquence quotidienne, avec une destination S3 (section 8.2), et passer à 8.3.

**Sinon (cas par défaut)**, **Scheduled Tasks → Add** :

- **Name** : `sauvegarde-base`
- **Container** : `db`
- **Frequency** : `0 3 * * *` (tous les jours à 3 h, heure du serveur)
- **Command** :
  ```
  sh -c 'pg_dump -U blm -d blm -Fc -f /backups/blm-$(date +%F).dump && find /backups -name "blm-*.dump" -mtime +14 -delete'
  ```

Les fichiers `blm-AAAA-MM-JJ.dump` sont conservés 14 jours dans le volume `pg-backups`.
Vérifier le lendemain : **Terminal** du service `db` → `ls -lh /backups`.

### 8.2 Copie hors du VPS (stockage S3 compatible)

1. Chez le fournisseur S3 : créer un **bucket privé** (ex. `blm-sauvegardes`) et une **clé d'accès limitée à ce bucket**.
   Activer si possible une règle de cycle de vie (suppression après 30 à 90 jours).
2. Dans Coolify : **Settings → S3 Storages → + Add** (ou *Storages* selon la version) : point d'accès (endpoint), région,
   bucket, clé et secret ; **Validate**.
3. Selon votre cas :
   - **sauvegarde Coolify du service `db`** (8.1, premier cas) : cocher **Save to S3** et choisir ce stockage ;
   - **tâche `sauvegarde-base`** (8.1, cas par défaut) : copier les fichiers vers le bucket. Le plus simple est une
     seconde tâche planifiée sur le **serveur** ou un script `rclone` / `aws s3 cp` sur le VPS qui envoie chaque nuit
     le dernier fichier du volume `pg-backups` vers le bucket (le chemin du volume sur l'hôte s'obtient avec
     `docker volume inspect <nom-du-volume> --format '{{ .Mountpoint }}'`). À défaut, téléchargez au moins une fois par
     semaine le dernier fichier `.dump` sur votre poste.
4. Vérifier qu'un fichier apparaît bien dans le bucket le lendemain.

### 8.3 Sauvegarde manuelle avant un déploiement qui contient une migration

Si le `git push` ajoute un fichier dans `drizzle/` : **Terminal** du service `db`, avant **Deploy** :

```
pg_dump -U blm -d blm -Fc -f /backups/blm-avant-deploiement-$(date +%F-%H%M).dump
```

### 8.4 Restauration (à tester une fois **avant l'ouverture de la bêta**)

1. Service **`app`** → **Stop** (plus aucune écriture).
2. **Terminal** du service **`db`** :
   ```
   ls -lh /backups
   pg_restore -U blm -d blm --clean --if-exists /backups/blm-AAAA-MM-JJ.dump
   ```
   (Fichier venant du bucket S3 : le copier d'abord dans le volume, par exemple
   `docker cp blm-AAAA-MM-JJ.dump <conteneur-db>:/backups/` depuis le terminal du serveur.)
3. Service **`app`** → **Start**. Les migrations déjà appliquées sont ignorées ; celles plus récentes que la sauvegarde
   sont rejouées automatiquement.
4. Vérifier `/api/ready`, se connecter, contrôler quelques contacts.

**Test recommandé, sans risque pour les vraies données** : dans le terminal `db`, restaurer dans une base jetable,
compter, puis la supprimer :

```
createdb -U blm blm_restore_test
pg_restore -U blm -d blm_restore_test /backups/blm-AAAA-MM-JJ.dump
psql -U blm -d blm_restore_test -c 'select count(*) from contacts;'
dropdb -U blm blm_restore_test
```

Notez le résultat (date, fichier, nombre de contacts) : il est demandé au Journal du projet (lot B.6).

### 8.5 Retour arrière après un déploiement raté

1. Restaurer la sauvegarde faite juste avant (8.3, puis 8.4), **ou** exécuter le script de retour arrière de la
   migration fautive : terminal `db` → `psql -U blm -d blm`, puis coller le contenu de
   `drizzle/rollbacks/<migration>.sql` (le fichier est dans le dépôt).
2. Dans Coolify, redéployer le **commit précédent** (onglet *Deployments* → commit voulu → *Redeploy*, ou `git revert`
   puis `git push`).

## 9. Envoi réel avec Resend

Tant que ces étapes ne sont pas faites, gardez `EMAIL_TRANSPORT=simulated` : rien ne part, les messages restent
consultables dans l'application.

### 9.1 Domaine d'envoi

1. Resend → **Domains → Add Domain** : utilisez un **sous-domaine dédié**, par exemple `mail.mondomaine.fr`
   (la réputation de votre domaine principal reste protégée).
2. Ajoutez chez votre registraire DNS les enregistrements que Resend affiche :
   - **SPF** (TXT sur le sous-domaine d'envoi, `v=spf1 include:amazonses.com ~all` ou la valeur indiquée par Resend) ;
   - **DKIM** (TXT `resend._domainkey…`) ;
   - **MX** de retour (bounce) si Resend le demande.
3. Ajoutez une politique **DMARC** sur le domaine principal si elle n'existe pas :
   `_dmarc.mondomaine.fr` TXT `v=DMARC1; p=none; rua=mailto:dmarc@mondomaine.fr` (passer à `p=quarantine` après
   quelques semaines sans problème).
4. Attendez le statut **Verified** dans Resend. Contrôle final : envoyez-vous un e-mail de test depuis l'application,
   ouvrez « Afficher l'original » (Gmail) : `SPF: PASS`, `DKIM: PASS`, `DMARC: PASS`.

### 9.2 Clé d'API

Resend → **API Keys → Create** : permission **Sending access** limitée au domaine d'envoi. Copiez-la dans
`RESEND_API_KEY` (elle n'est affichée qu'une fois).

### 9.3 Webhook (événements délivré, ouvert, cliqué, rebond, plainte)

1. Resend → **Webhooks → Add Endpoint** : URL `https://app.mondomaine.fr/api/webhooks/resend`, cocher tous les
   événements `email.*`.
2. Copier le **Signing Secret** (`whsec_…`) dans `RESEND_WEBHOOK_SECRET`.

### 9.4 Étape intermédiaire recommandée : liste d'autorisation (bêta)

Avant d'écrire aux vrais contacts, faites vos essais en **envoi réel limité** :
`EMAIL_TRANSPORT=allowlist`, `EMAIL_ALLOWLIST=vous@exemple.fr` (plusieurs adresses ou `@domaine`, séparées par des
virgules), plus `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS` et `RESEND_WEBHOOK_SECRET`, puis **Redeploy**. Seules ces adresses
reçoivent un vrai e-mail ; tous les autres destinataires restent simulés. Les journaux affichent
`startup.email_allowlist_mode` à chaque démarrage pour rappeler que ce mode est actif. Vérifiez une Campagne vers vos
adresses, le lien de désinscription, un clic et la remontée des événements du webhook.

### 9.5 Bascule vers l'envoi à tous

Dans Coolify : `EMAIL_TRANSPORT=resend`, `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS=envoi@mail.mondomaine.fr`,
`RESEND_WEBHOOK_SECRET`, puis **Redeploy**. Si l'une manque, le conteneur ne démarre pas et `startup.failed` nomme la
variable. Dans l'application, l'envoi réel exige aussi l'expéditeur complet du workspace (adresse postale comprise).
Faites un premier envoi vers vos propres adresses, puis vérifiez dans Resend (*Webhooks → Deliveries*) que les
événements arrivent en `200`.

## 10. Réouvrir temporairement l'inscription (coach testeur)

Un coach testeur crée son propre workspace pendant une courte fenêtre :

1. Coolify : `AUTH_SIGNUP_ENABLED=true` → **Redeploy**.
2. Envoyez-lui le lien `https://app.mondomaine.fr/inscription` ; il crée son compte (mot de passe de 12 caractères
   minimum). Son workspace est créé à sa première connexion, isolé du vôtre.
3. Dès qu'il est inscrit : `AUTH_SIGNUP_ENABLED=false` → **Redeploy**. Vérifiez que `/inscription` affiche de nouveau
   « Les inscriptions sont fermées ».

Les membres de **votre** équipe rejoindront votre workspace par invitation (lot B.3, à venir), pas par cette procédure.

## 11. Mettre à jour l'application

1. `git push` sur `main`.
2. Si le push contient une migration (`drizzle/`) : sauvegarde manuelle (8.3).
3. Coolify → **Deploy** (ou webhook GitHub automatique si vous l'activez).
4. Vérifier `startup.migrations_applied` dans les Runtime Logs, `/api/ready` à 200, une connexion.

Pendant un redéploiement, l'application est indisponible quelques secondes (les conteneurs sont recréés). Un envoi
interrompu est repris par la tâche planifiée, sans double envoi.

## 12. Journaux

**Runtime Logs** du service `app` : une ligne JSON par événement (`level`, `event`, `time` et des identifiants).
Aucun e-mail, nom, mot de passe, jeton ni contenu de message n'y figure. Événements utiles :

| Événement | Signification |
|---|---|
| `startup.env_checked`, `startup.migrations_applied`, `startup.bootstrap_*` | démarrage (section 5) |
| `startup.failed` | démarrage interrompu : le champ `message` nomme la variable ou l'étape fautive |
| `startup.no_user` | aucun compte et pas de variables `BOOTSTRAP_*` : personne ne peut se connecter |
| `request.failed` | erreur serveur ; le champ `digest` correspond au code affiché à l'utilisateur |
| `health.ready_failed` | `/api/ready` n'a pas joint la base |
| `email.*` | envoi (lots, tentatives, plafonds) |

Les journaux sont limités à 5 fichiers de 10 Mo par conteneur (rotation automatique).

## 13. Dépannage

| Symptôme | Cause probable et solution |
|---|---|
| « No Available Server » | Le domaine n'a pas le suffixe `:3090`, ou `app` n'est pas encore *healthy* (Runtime Logs). |
| `app` redémarre en boucle, `startup.failed` | Variable manquante ou invalide (nommée dans le message), mot de passe initial de moins de 12 caractères, ou migration en échec. Corriger puis **Redeploy**. |
| `BETTER_AUTH_URL` refusée | Elle doit être en `https://`, sans `:3090`, sans `/` final. |
| La connexion « ne fait rien » / renvoie à la page de connexion | Site ouvert en `http://`, ou `BETTER_AUTH_URL` différente de l'adresse réellement utilisée. |
| Impossible de se connecter en administrateur | Compte non créé : chercher `startup.bootstrap_*` dans les journaux. `startup.bootstrap_skipped` = un compte existait déjà (la variable n'est pas relue). |
| `/api/ready` répond 503 (`/api/health` 200) | L'application ne joint pas la base : service `db` arrêté ou en cours de redémarrage. Elle se rétablit seule. |
| La tâche d'envoi affiche `401` | `CRON_SECRET` absent ou modifié ; la commande lit la variable du conteneur, ne pas y coller de secret. |
| E-mails en attente qui ne partent pas | Tâche planifiée absente ou en échec (section 7), plafond du jour atteint, ou expéditeur incomplet. |
| Webhook Resend en `503` | `RESEND_WEBHOOK_SECRET` absent. En `400` : secret différent de celui affiché par Resend (signature refusée). |
| Liens de désinscription invalides | `UNSUBSCRIBE_SECRET` a changé : restaurer l'ancienne valeur depuis le gestionnaire de mots de passe. |
| Données perdues après suppression de la ressource | Les volumes ont été supprimés avec elle : restaurer depuis la copie S3 (section 8.4). |

### Vérifier que `TRUST_PROXY` est sûr

La limitation de débit doit voir la **vraie** IP du visiteur, et un visiteur ne doit pas pouvoir en inventer une.
Depuis votre poste :

```bash
for i in $(seq 1 12); do
  curl -s -o /dev/null -w '%{http_code}\n' -H "X-Forwarded-For: 1.2.3.$i" \
    -H 'content-type: application/json' -X POST \
    -d '{"email":"x@exemple.fr","password":"mauvais-mot-de-passe"}' \
    https://app.mondomaine.fr/api/auth/sign-in/email
done
```

Attendu : des `401` puis des **`429`** au-delà de 10 tentatives par minute, **malgré** l'en-tête qui change à chaque
appel. Si vous n'obtenez jamais de `429`, Traefik accepte les en-têtes `X-Forwarded-*` fournis par le client
(option `forwardedHeaders.insecure`) : la retirer de la configuration du proxy Coolify (*Servers → Proxy*).
Attendez une minute après ce test avant de vous reconnecter.

## 14. Tester l'image sur votre poste (facultatif)

Avec Docker Desktop lancé, à la racine du dépôt :

```bash
docker compose -p blm-image-test -f docker-compose.with-db.yml -f docker-compose.local.yml up -d --build
```

- Application : `http://localhost:3091` (administrateur de test : voir `docker-compose.local.yml`).
- Le nom de projet `-p blm-image-test` isole cette pile de la base de développement.
- Arrêt et suppression des données de **cette pile seulement** :
  ```bash
  docker compose -p blm-image-test -f docker-compose.with-db.yml -f docker-compose.local.yml down -v
  ```
