# ADR 008 — Envoi d'e-mails : consentement, file d'envoi, transport, désinscription et webhooks

**Statut** : Acceptée (validée par l'utilisateur le 2026-12-01 : « ok pour tout » sur les 3 points, plan Vercel Hobby ; migration `0005_envoi_emails` appliquée)
**Date** : 2026-12-01
**Complète** : ADR 001 (UUID, `workspaceId`, filtre applicatif puis RLS), ADR 003 (Segments), ADR 004 (Profil de marque, limitation de débit en base), ADR 005 (preuve du consentement du quiz). Ne modifie aucune décision antérieure.
**Spécification** : `docs/phases/phase-3-prd.md` (règles et critères, qui font foi) ; `docs/phases/phase-3-spec-technique.md` (schéma, services, routes, migration `0005`).

## Contexte

Les contacts sont captés (Phase 1, Phase 2) mais rien ne leur écrit. Le lot 1 doit permettre « d'envoyer une première newsletter légale à un groupe de consentants » : jamais à quelqu'un qui n'a pas dit oui, arrêt immédiat dès qu'il dit non, sans double envoi, sans infrastructure supplémentaire (Vercel + PostgreSQL seulement), avec un mode simulé qui ne touche jamais le réseau. Le modèle doit aussi servir les statistiques (3.4), les Modèles (3.3) et les Séquences (3.1) sans refonte.

État de l'existant relevé avant conception :
- `contacts` porte `consent_at` et `consent_source` (nullables). **Pas de version du texte** : elle vit seulement dans l'Activité `quiz_completed.metadata.consent.textVersion` (ADR 005) et dans `quiz_versions.consent_version`.
- `enrichContactInTx` ne remplit `consent_at` / `consent_source` que s'ils sont `NULL` : un contact déjà daté ne serait jamais « re-consenti ». `POST /api/contacts` accepte `consentAt` et `consentSource` ; l'import écrit `null` ; le quiz les écrit quand la case est cochée.
- `interactions_type_ck` contient déjà `email_sent` (réservé, jamais écrit). `rate-limit.ts` (table `public_rate_limits`, clé HMAC d'IP) est réutilisable. Le proxy n'exempte que `/api/public/*` et `/q/*`.
- Aucune dépendance e-mail n'est installée (`resend`, `@react-email/*`). `/api/brand/logo` exige une session : inutilisable dans un e-mail.

## Décision

### 1. Réglages d'envoi du workspace : `email_settings` (1-1, clé primaire = `workspace_id`)

Expéditeur (`sender_name`, `reply_to_email`), identité légale (`legal_name`, `legal_address`), plafonds (`daily_limit` défaut 500, `monthly_limit` défaut 10 000), `track_opens` (faux), `quiz_consent_reviewed_at` (voir §3). Ligne créée au premier enregistrement ; **absente ou incomplète = Expéditeur incomplet** : tout envoi (réel, simulé, test) est refusé avec renvoi vers Paramètres > Expéditeur (le pied de page légal ne peut pas être rendu sans identité). Complet = les quatre champs renseignés.
- **Domaine unique de la plateforme** : l'adresse technique d'envoi est une variable d'environnement (`EMAIL_FROM_ADDRESS`, sous-domaine vérifié chez Resend), identique pour tous les workspaces. Le workspace choisit nom affiché et adresse de réponse (`Reply-To`). Le domaine propre à chaque workspace (revente) viendra par colonne additive.
- **Plafond effectif** = le plus bas de `daily_limit` du workspace et de `EMAIL_DAILY_LIMIT_MAX` (plateforme) ; idem mensuel. Modifier les plafonds : admin (`configure`). Les valeurs du plan Resend **n'ont pas pu être vérifiées en ligne** pendant cette conception : elles sont en configuration, à confirmer par l'utilisateur et `devops` avant le déploiement.
- Champs validés contre l'injection d'en-tête (CHECK : pas de retour à la ligne, chevron ni guillemet dans le nom ; adresse de réponse normalisée).

### 2. Attestation de consentement en masse : `consent_attestations`

Une ligne par opération de l'admin : texte exact affiché (`statement_text`) et sa version, **référence de la preuve obligatoire** (`proof_reference`, par ex. « export de l'ancien outil du 12/03/2024, classé dans… » : forcer la saisie fait de l'attestation un acte réfléchi, pas un clic), périmètre lisible (`scope_label`), nombre de contacts passés à valide. Jamais modifiée ni supprimée (la clé étrangère de `contacts` est `restrict`). Chaque contact concerné reçoit une Activité `consent_recorded` (méthode `attested`, `attestationId`). Source écrite sur le contact : `Import attesté`.
Règles : un contact `withdrawn` n'est **jamais** touché (le décompte de confirmation l'exclut et l'affiche) ; un contact déjà `granted` n'est pas modifié ; `consent_at` / `consent_source` existants sont conservés (preuve d'origine plus forte), sinon posés à la date d'attestation et à `Import attesté`.

### 3. Modèle du consentement et règle d'éligibilité unique

**Six colonnes ajoutées à `contacts`** (les deux existantes, `consent_at` et `consent_source`, deviennent la *preuve*, pas la décision) :

| Colonne | Rôle |
|---|---|
| `consent_status` `text NOT NULL DEFAULT 'unknown'` | `unknown` / `granted` / `withdrawn` (CHECK) : **seul `granted` rend éligible**. Toute ligne existante devient `unknown`, y compris celles qui portent un `consent_at` de quiz : décision 1 de l'utilisateur (« valides seulement si je le confirme ») |
| `consent_text_version` `integer NULL` | version du texte acceptée (quiz : `quiz_versions.consent_version`) |
| `consent_attestation_id` `uuid NULL` | attestation d'origine (clé composite `restrict`) |
| `consent_withdrawn_at`, `consent_withdrawn_reason` | désinscription : `link`, `one_click` (bouton de la messagerie) ou `complaint` ; présents ensemble et seulement si `withdrawn` (CHECK de cohérence) |
| `unreachable_at` `timestamptz NULL` | rebond définitif (§4) |

CHECK de cohérence : `withdrawn` ⇔ date et motif présents ; `granted` ⇒ `consent_at` et `consent_source` présents. Pas de table d'historique par contact : **l'historique est le fil d'Activités** (`consent_recorded`, `email_unsubscribed`, `email_resubscribed`, `email_bounced`), qui porte la preuve (texte, version) ; la pièce d'une attestation en masse vit dans `consent_attestations`.

**État calculé** (jamais stocké), `resolveMarketingState` dans `src/lib/marketing-eligibility.ts`, fonction pure : priorité `unsubscribed` (withdrawn) > `unreachable` > `unknown` > `valid` (granted). Un contact désinscrit **et** injoignable s'affiche « Désinscrit » (le refus exprès prime). Une seule expression SQL équivalente (`marketingStateSql`, même fichier ou `src/server/services/marketing-eligibility.ts`) sert le filtre « Consentement », le panneau de la vue d'ensemble, la résolution des destinataires et la relecture à l'envoi ; un test de parité confronte la fonction pure et la requête sur les 12 combinaisons (3 statuts × joignable ou non × adresse valide ou non).

**Règle d'éligibilité** (une fonction, `isEligible` / `eligibleCondition(workspaceId)`) : `consent_status = 'granted'` ET `unreachable_at IS NULL` ET adresse valide (forme minimale ; le CHECK `lower(btrim)` existe déjà). **Appliquée trois fois, jamais contournable depuis l'interface** : (1) décompte et récapitulatif avant envoi, (2) au lancement, qui crée une ligne `excluded` pour chaque non-éligible, (3) **à l'envoi, par lot, juste avant le rendu** : un contact devenu non éligible entre-temps passe en `skipped` avec son motif. Aucun chemin d'écriture (action groupée, import, API) ne pose `granted` sur un `withdrawn`.

**Transitions autorisées** (service unique `recordConsentInTx`, seul code qui écrit ces colonnes) :

| De → vers | Déclencheur | Condition |
|---|---|---|
| `unknown` → `granted` | quiz (case cochée), `POST /api/contacts` avec `consentAt` et `consentSource`, attestation admin | quiz : voir « porte du texte » ; API : `consentAt` non futur |
| `withdrawn` → `granted` | nouveau consentement explicite (case cochée d'un quiz, API) **ou** « Se réabonner » du contact | la date du nouveau consentement est **strictement postérieure** à `consent_withdrawn_at` ; le motif `complaint` interdit « Se réabonner » par le lien (nouveau consentement explicite seulement) |
| `granted` → `withdrawn` | lien, un clic de la messagerie, plainte | idempotent : une seconde fois, aucun effet ni Activité |
| `unknown` → `withdrawn` | idem | oui (un refus s'enregistre même sans consentement connu) |
| n'importe lequel → `granted` par import, saisie manuelle ou case **décochée** | | **jamais** |

**Porte du texte de quiz (précision de l'architecte, à valider)** : le texte par défaut ne promet pas d'e-mail marketing (Journal du 2026-11-28). Si une capture de quiz accordait `granted` dès la migration, les nouveaux contacts arriveraient valides sous l'ancien texte. Un quiz n'accorde donc `granted` que si **la version publiée du quiz est postérieure à `email_settings.quiz_consent_reviewed_at`** (date saisie par l'admin : « j'ai revu le texte de consentement de mes quiz »). Sinon la preuve est écrite (`consent_at`, `consent_source`, Activité) mais `consent_status` reste `unknown`. Coût : une colonne et une comparaison de dates ; sans elle, la promesse « aucun envoi sous l'ancien texte » repose sur la mémoire de l'équipe.
`enrichContactInTx` ne doit plus se contenter de « compléter les champs `NULL` » pour ces colonnes : elles passent par `recordConsentInTx` (sinon un contact existant qui coche la case ne serait jamais consenti).

**Adresse modifiée** : changer l'e-mail d'un contact remet `unreachable_at` à `NULL` (nouvelle adresse) ; ne touche pas au consentement. (Tâche `backend`, à tester.)

### 4. « Injoignable » : rebond définitif et plainte

- **Rebond définitif** (`email.bounced` avec `bounce.type = 'Permanent'`) : message `bounced`, contact `unreachable_at = now()` (une seule fois), Activité `email_bounced`. Rebond temporaire (`Transient`, `Undetermined`) : événement conservé, **aucun effet** sur le contact.
- **Plainte pour spam** (`email.complained`) : message `complained`, contact `withdrawn` motif `complaint`, Activité `email_unsubscribed` (`reason: complaint`). Les envois en attente du contact sont annulés (§11).
- Le contact injoignable reste « Désinscrit » s'il l'est aussi (priorité §3). Retour à joignable : uniquement par changement d'adresse.

### 5. Campagnes, ciblage, figement : `email_campaigns`, `email_campaign_selection`

- **Contenu** : document JSON de blocs validé par Zod (`{ version: 1, firstNameFallback, blocks }`), jamais du HTML (§13). Objet, texte d'aperçu, nom interne. Modifiable **seulement** en `draft` : la mise à jour est `UPDATE … WHERE status = 'draft'` (aucune fenêtre de course avec le lancement).
- **Ciblage** : `target_mode` ∈ `segment | tags | selection | all`, un seul à la fois. `segment` : `target_segment_id` ; `tags` : `target_tag_ids uuid[]` (20 au plus, « l'une au moins ») ; `selection` : liste fixe dans `email_campaign_selection` (instantané pris depuis la Liste, composite `cascade` sur contact) ; `all`. **`target_segment_id` n'a volontairement pas de clé étrangère** : une clé `restrict` interdirait de supprimer un Segment utilisé par une Campagne (même ancienne), une clé `set null` composite viole `workspace_id NOT NULL`. L'existence est revérifiée dans le workspace à chaque lecture et au lancement (« Segment supprimé : choisissez un autre ciblage »). Le libellé du ciblage est figé au lancement (`target_label`).
- **Résolution** (`resolveCampaignRecipients`, un service) : (1) ensemble candidat selon le mode, **dans le workspace** (Segment : `buildContactFilterCondition` existant avec les filtres relus par `parseStoredSegmentFilters` ; critères obsolètes ignorés **et comptés** pour le message d'avertissement) ; (2) classement de chaque candidat par `marketingStateSql` : destinataire ou exclu avec motif (`unsubscribed` > `unreachable` > `unknown_consent`).
- **Récapitulatif** : un `count(*) FILTER` par motif, sans charger de contacts ; liste des exclus paginée.
- **Lancement** (admin, droit `send`), UNE transaction : (a) `UPDATE email_campaigns SET status = 'sending', launched_at = now() … WHERE id = :id AND workspace_id = :ws AND status = 'draft' RETURNING` : si aucune ligne, le second lancement est refusé (`DUPLICATE`) ; (b) contrôles bloquants (Expéditeur complet, objet, au moins un bloc, liens valides, domaine configuré hors simulé) ; (c) le client envoie le **décompte qu'il a vu** (`expectedRecipientCount`) : s'il diffère du décompte relu, refus « le nombre de destinataires a changé, relisez » (garantit « décompte de la confirmation = messages créés ») ; (d) **un seul `INSERT … SELECT`** crée un message par contact candidat : `queued` pour les éligibles, `excluded` + motif pour les autres, `ON CONFLICT (workspace_id, dedupe_key) DO NOTHING` ; (e) figement : `recipient_count`, `excluded_counts`, `target_label`, `brand_snapshot`.
- **Figement de la liste = les lignes de messages** : modifier le Segment ou les contacts ensuite ne change rien. Les exclus du lancement y figurent aussi (liste consultable sur la page de la Campagne sans table supplémentaire).
- **Annulation** (admin) : `queued` → `cancelled` (motif `campaign_cancelled`), `status = 'cancelled'` ; les messages en vol (`sending`) aboutissent. **Renvoyer les échecs** (admin) : `failed` → `queued` (tentatives remises à 0), Campagne de nouveau `sending` ; les autres statuts ne sont jamais rejoués (clé d'idempotence).
- **Fin** : le travailleur passe la Campagne en `sent` quand plus aucun message n'est `queued` ni `sending`. « Envoyée avec échecs » = `sent` avec au moins un `failed` (déduit, non stocké).
- **Dupliquer** : copie du contenu et du ciblage (hors `selection`, liste à revalider), nouveau brouillon ; aucun message copié.
- **Prêt pour le lot 2 et le lot 3** : `scheduled_at` et le statut `scheduled` existent (« Programmer », coupable) ; les Modèles (3.3) seront une table `email_templates` et une colonne `template_id` additive ; les Séquences (3.1) ajouteront leurs tables et relâcheront `campaign_id NOT NULL` de `email_messages` (§6), sans toucher au reste.

### 6. Messages et file d'envoi : `email_messages` (une table = destinataire, message et file)

Une ligne par contact et par Campagne. Clés : `dedupe_key` (`campaign:<campagne>:<contact>` ; test : `test:<campagne>:<uuid>`) avec **`UNIQUE (workspace_id, dedupe_key)`** : c'est la garantie « un seul envoi par contact et par Campagne », en base. `status` (10 valeurs, constantes dans `src/db/constants.ts`), `attempts` (0 à 3, CHECK), `next_attempt_at`, `locked_at`, `dispatch_batch_id`, `provider_message_id` (unique partiel), dates par étape (`sent_at`, `delivered_at`, `bounced_at`, `complained_at`, `failed_at`, `unsubscribed_at`), colonnes **déjà prêtes pour 3.4** (`first_clicked_at`, `first_opened_at`), `last_error_code` (code générique), `rendered` (jsonb, **simulé seulement**).
- **Pas de copie de l'adresse** pour une Campagne : le travailleur relit l'adresse du contact au moment de l'envoi (une adresse corrigée est prise en compte ; supprimer le contact supprime ses messages, droit à l'effacement). Seul un test stocke `to_email` (l'adresse de l'utilisateur connecté, `contact_id NULL`).
- **Transitions** (service unique, jamais d'`UPDATE status` ailleurs) : `queued → sending` (réclamation) ; `sending → sent | queued (réessai) | failed | skipped` ; `sent → delivered | bounced | complained` (webhooks) ; `queued → cancelled` (annulation, désinscription) ; `failed → queued` (renvoi). Un événement qui arrive dans le désordre ne fait jamais reculer (rang : `sent < delivered < bounced < complained`, un `delivered` tardif après un `bounced` est enregistré mais ne change pas le statut).
- **Index** : `email_messages_due_idx (next_attempt_at) WHERE status = 'queued'` (file), `email_messages_stuck_idx (locked_at) WHERE status = 'sending'` (reprise), `(workspace_id, campaign_id, status)` (page de la Campagne), `(workspace_id, contact_id)` (désinscription, fiche).

### 7. Plafonds : table `email_usage` (réservation atomique)

Plutôt que compter les messages envoyés (course entre deux exécutions simultanées qui dépasseraient le plafond), le travailleur **réserve** des emplacements avant de réclamer des messages : lignes `(workspace_id, 'day', jour de Paris)` et `(workspace_id, 'month', premier du mois)`, créées à zéro puis verrouillées `FOR UPDATE` dans une courte transaction ; `accordé = min(demandé, plafond jour − réservé jour, plafond mois − réservé mois)`, les deux compteurs sont incrémentés dans la même transaction. Un lot qui échoue **sans qu'aucun message ne soit accepté** rend ses emplacements ; une exécution interrompue ne les rend pas (prudence : on ne dépasse jamais, quitte à perdre quelques emplacements du jour). Les envois de test et (plus tard) de Séquences consomment le même plafond ; le mode simulé aussi (le comportement « étalement » est ainsi testable sans réseau).
**Étalement** : le plafond atteint, les messages restent `queued` ; la prochaine exécution après minuit (Paris) reprend. La page de la Campagne affiche « N envoyés sur M, reprise demain » (restant = `queued`, jour de reprise = demain si le jour est plein). Priorité entre Campagnes : la plus ancienne lancée d'abord.

### 8. Webhooks Resend : `src/app/api/webhooks/resend/route.ts` + `email_events`

Ordre strict de la route (`runtime = 'nodejs'`, `dynamic = 'force-dynamic'`, `POST` seul, 405 sinon) :
1. **Corps brut** : `await req.text()` ; secret `RESEND_WEBHOOK_SECRET` absent → 503 sans traitement (fail secure).
2. **Signature avant tout** : en-têtes `svix-id`, `svix-timestamp`, `svix-signature` ; absents → 400. Horodatage hors de ±5 minutes → 400. Calcul `HMAC-SHA256` de `"<svix-id>.<svix-timestamp>.<corps brut>"` avec la clé `base64decode(secret sans le préfixe whsec_)`, comparaison **en temps constant** (`timingSafeEqual`) avec chacune des signatures `v1,<base64>` (séparées par des espaces ; la rotation de secret en émet deux). Implémenté **à la main avec `node:crypto`** (≈ 30 lignes, test sur vecteurs fixes) pour ne pas installer `svix` : le format est documenté et stable.
3. Signature invalide : 400 sans corps utile, **aucune lecture de base**, et compte d'échecs par empreinte d'IP (`consumeRateLimit`, 30 / 10 min → 429).
4. Seulement ensuite : JSON, Zod (type, `created_at`, `data.email_id`, `bounce.type`, `click.link`), puis **une transaction** : `INSERT INTO email_events … ON CONFLICT (provider_event_id) DO NOTHING RETURNING` ; **aucune ligne = événement déjà traité = 200 sans effet** ; sinon l'effet est appliqué dans la même transaction (la ligne d'événement et l'effet réussissent ou échouent ensemble).
5. Message inconnu (`provider_message_id` introuvable), type non géré, `opened` avec `track_opens` faux : **200 et rien d'écrit**. Le `workspace_id` vient du message, **jamais** de la charge utile. Erreur de base : 500 (Resend rejoue).
6. Effets : `delivered` → `delivered_at`, statut `delivered` ; `bounced` permanent → §4 ; `complained` → §4 ; `failed` → message `failed` (`last_error_code = 'provider_failed'`) ; `clicked` → événement conservé seulement (lot 2 : `first_clicked_at`, Activité `email_clicked`) ; `opened` → événement conservé si `track_opens`, sinon ignoré.
- **`email_events`** ne stocke que `data` retenu (type et sous-type de rebond, lien cliqué) : **jamais d'adresse, d'objet ni de contenu**. Identifiant d'événement unique sur toute la plateforme.
- **Proxy** : `/api/webhooks/resend` n'a pas de cookie ; il rejoindrait le `401` de `/api/*`. Ajouter **ce chemin précis** (pas `/api/webhooks/` en bloc : le webhook Stripe de la Phase 6 aura son propre test) à une liste d'exceptions du proxy, avec test ; la route fait elle-même son contrôle (signature).
- **Réglage du domaine chez Resend** (prérequis `devops`) : suivi des **ouvertures désactivé** au niveau du domaine (sinon le pixel est inséré quoi que fasse `track_opens`), suivi des clics selon la décision 3 (clics oui).

### 9. Transport : interface, simulé, Resend

`src/server/email/transport.ts` : `interface EmailTransport { sendBatch(emails, { idempotencyKey }): Promise<SendOutcome[]>; sendOne(email, { idempotencyKey }): Promise<SendOutcome> }` ; `SendOutcome` = `accepted { providerId }` | `retryable { code }` (429, 5xx, réseau, délai) | `rejected { code }` (4xx de validation). Trois modes par `EMAIL_TRANSPORT` :
- **`simulated`** (défaut, en local et en test) : aucun appel réseau, aucune importation du client Resend ; le message rendu (objet, HTML, texte, en-têtes) est écrit dans `email_messages.rendered` ; le message passe `sent` avec `transport = 'simulated'`. Consultable (« voir le message ») ; purgé après 30 jours (à la fin de chaque exécution).
- **`allowlist`** (réel limité) : un transport de routage envoie réellement **seulement** les adresses de `EMAIL_ALLOWLIST` (adresses exactes ou `@domaine`, minuscules) ; **toute autre adresse est simulée** (`transport = 'simulated'` sur son message). Jamais en production : si `NODE_ENV = production`, ce mode est refusé au démarrage de l'exécuteur (erreur, pas de repli).
- **`resend`** (réel) : exige `RESEND_API_KEY` et `EMAIL_FROM_ADDRESS`. **Clé absente : repli en simulé avec un avertissement journalisé et un bandeau visible dans l'interface** (« mode simulé : aucun e-mail réel n'est envoyé »), jamais une erreur silencieuse.
- `getEmailTransport()` lit l'environnement une fois par exécution ; les tests injectent un `FakeTransport` (succès, erreur temporaire, erreur définitive, réponses partielles) : **le client Resend n'est jamais construit dans les tests**, et un fichier d'initialisation Vitest remplace `fetch` par une fonction qui lève (tout appel réseau accidentel échoue bruyamment).
- **Resend** : envoi groupé `POST /emails/batch` (≤ 100 messages), en-tête `Idempotency-Key` ; erreurs 429 / 5xx = `retryable`, autres 4xx = `rejected`. Sur un rejet 4xx d'un **lot**, l'exécuteur retente **chaque message seul** (clé `msg:<id>`), pour qu'une adresse invalide ne fasse pas échouer 99 messages valides. Cadence : ≤ 2 requêtes par seconde (limite par défaut de l'API, à vérifier). *Ces comportements (envoi groupé, clé d'idempotence valable 24 h, signature Svix) sont issus de la connaissance de l'API à la date de rédaction ; ils n'ont pas pu être revérifiés en ligne et sont à contrôler à l'implémentation (la tâche l'inscrit).*

**Paquets nécessaires (à valider avec `dependency-guard`, rien n'est installé)** :
1. `@react-email/components` (rendu des blocs en HTML compatible messageries ; inclut `render`) ;
2. `resend` (SDK officiel, pour `sendBatch` / `sendOne`) ;
3. **pas** de `svix` (signature écrite à la main), pas de `@react-email/render` séparé si `components` le réexporte (à vérifier à l'installation).
Alternative sans `resend` : appel `fetch` direct à l'API (≈ 60 lignes) ; écartée par recommandation car le SDK suit les évolutions de l'API et le transport reste mockable de toute façon (versions relevées sur npm le 2026-12-01 : `resend` 6.41.0, `@react-email/components` 1.0.12).

### 10. Traitement planifié de la file, sans infrastructure supplémentaire

**Route** `GET /api/cron/email-dispatch` (`runtime = 'nodejs'`) : exige `Authorization: Bearer <CRON_SECRET>` (nom exact de la variable que Vercel Cron envoie automatiquement), comparaison en temps constant ; secret absent ou différent : 401 sans détail ; hors proxy (`/api/cron/` ajouté aux exceptions, sans cookie) ; jamais appelable sans le secret. **Trois déclencheurs, une seule logique** (`dispatchEmails`) :
1. **Vercel Cron** : `vercel.json` `*/5 * * * *` (filet de sécurité : reprise, étalement du lendemain, files longues). Plan Hobby : une exécution par jour au plus ; plan Pro : jusqu'à une par minute. **Le plan Vercel de l'utilisateur est à confirmer** (point 3).
2. **Immédiatement après « Envoyer »** : la Server Action appelle `after(() => dispatchEmails({ workspaceId }))` (`next/server`) : le premier lot part sans attendre le cron ; si `after` est interrompu, le cron reprend (idempotence).
3. **Secours gratuit** quel que soit le plan : une GitHub Action `schedule` (toutes les 5 minutes) qui appelle la route avec le secret. Locale : `curl` ou script npm.

**`dispatchEmails({ workspaceId?, deadlineMs })`**, borné par un budget de temps (`maxDuration` de la route moins une marge ; 50 s par défaut), boucle jusqu'à épuisement, plafond ou échéance :
1. **Reprise** : les messages `sending` verrouillés depuis plus de 10 minutes repassent `queued` en **gardant leur `dispatch_batch_id`**, donc la même clé d'idempotence Resend : si le premier appel avait réussi sans que la base le sache, Resend renvoie la première réponse au lieu de réenvoyer.
2. **Réservation** de capacité (§7) pour un workspace ayant des messages dus ; Expéditeur incomplet : le workspace est sauté (journalisé).
3. **Réclamation** : `UPDATE … SET status = 'sending', locked_at = now(), attempts = attempts + 1, dispatch_batch_id = coalesce(…, gen_random_uuid()) WHERE id IN (SELECT id … WHERE status = 'queued' AND next_attempt_at <= now() AND campaign.status = 'sending' ORDER BY campagne lancée, id LIMIT :k FOR UPDATE SKIP LOCKED) RETURNING` : **deux exécuteurs simultanés ne prennent jamais la même ligne**. Le lot ne dépasse jamais 100.
4. **Relecture d'éligibilité** des contacts du lot (§3) : non éligible → `skipped` + motif, emplacement rendu.
5. **Rendu** par message (§13), **hors transaction** (aucune transaction ouverte pendant un appel réseau), puis envoi groupé avec la clé `batch:<dispatch_batch_id>`.
6. **Résultat**, une transaction par lot : acceptés → `sent`, `sent_at`, `provider_message_id`, `transport`, **Activités `email_sent` insérées en bloc seulement pour les lignes réellement passées de `sending` à `sent`** (un rejeu ne duplique pas) ; erreurs temporaires → `queued` avec attente croissante (2 min, puis 10 min) ; troisième échec ou erreur définitive → `failed` avec `last_error_code` ; emplacements des messages non acceptés rendus.
7. **Cadence** : au moins 600 ms entre deux appels Resend. **Fin de Campagne** : plus aucun `queued` / `sending` → `sent`, `completed_at`. Purge des messages simulés de plus de 30 jours.
8. **Conflit de contenu** (409 d'idempotence : la charge utile a changé entre deux tentatives) : message `failed`, code `idempotency_conflict`, **jamais rejoué automatiquement** (il a peut-être été envoyé) ; visible dans « échecs » pour décision humaine.

### 11. Désinscription

- **Jeton** : signé sans état, `v1.<base64url(charge)>.<base64url(HMAC-SHA256)>` ; charge = version, `workspace_id`, `contact_id`, `message_id` (16 octets chacun ; identifiant nul pour un test) ; clé `EMAIL_TOKEN_SECRET` (≥ 32 caractères, distincte des autres). **Pas de table de jetons**, pas d'expiration courte (le lien d'un vieux message doit fonctionner : PRD §4.2) ; non devinable (HMAC complet de 256 bits) ; non réutilisable ailleurs (workspace et contact sont dans la charge signée ; **chaque requête filtre quand même `workspace_id` et `id`**). Rotation : changer le secret invalide tous les liens émis (à ne faire qu'en cas de fuite). Vérification en temps constant.
- **Routes publiques** : page `/desinscription/[jeton]` (dossier de page publique, `/desinscription/` ajouté à `PUBLIC_PAGE_PREFIXES` du proxy avec test) ; `POST /api/public/email/unsubscribe/[jeton]` (déjà couvert par `/api/public/`) pour le **un clic** de la messagerie ; actions « Se désinscrire » et « Se réabonner » de la page. En-têtes de la page : `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `noindex`. Limitation de débit par empreinte d'IP (`consumeRateLimit`, nouvelles clés `unsubscribe`).
- **En-têtes de chaque message marketing** : `List-Unsubscribe: <https://…/api/public/email/unsubscribe/<jeton>>` et `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (RFC 8058) ; pas de variante `mailto:` (il faudrait recevoir du courrier).
- **Désinscription en deux temps depuis le pied de page (écart motivé au PRD §4.2, point 1 à valider)** : le lien ouvre une page qui affiche « Se désinscrire de <Expéditeur> ? » avec **un seul bouton** (aucune saisie, aucune connexion) ; le bouton envoie la désinscription. Raison : des passerelles de sécurité des messageries professionnelles et des antivirus ouvrent automatiquement les liens des e-mails ; une désinscription effectuée par un simple `GET` désinscrirait des gens qui ne l'ont jamais demandé, **définitivement et silencieusement**. Le **un clic de la messagerie** (`POST`, RFC 8058) reste immédiat. Le critère « le lien désinscrit sans connexion » reste vrai (un geste, sans compte).
- **Effets**, une transaction, idempotents : `UPDATE contacts SET consent_status = 'withdrawn', consent_withdrawn_at, reason WHERE workspace_id AND id AND consent_status <> 'withdrawn' RETURNING` ; **si une ligne est retournée seulement** : Activité `email_unsubscribed` (`messageId`, `campaignId`, `reason`), `email_messages.unsubscribed_at` du message d'origine, messages `queued` du contact (toutes Campagnes) → `cancelled` (motif `unsubscribed`). Une seconde utilisation ne change rien et n'écrit rien. (Lot 3 : les inscriptions de Séquences s'arrêteront ici.)
- **Réponse uniforme** : jeton absent, falsifié, d'un autre format ou d'un contact supprimé : même page « Ce lien n'est plus valide », même code 200 (aucune information sur l'existence). Adresse affichée masquée (« m***@gmail.com ») seulement pour un jeton valide.
- **Réabonnement** : bouton « Se réabonner » → `granted` (source `Réabonnement (lien de désinscription)`, `consent_at = now`), efface les colonnes de retrait, Activité `email_resubscribed` ; refusé si le retrait était une `complaint` ; ne rend pas la joignabilité.
- **Test** : le message de test porte un jeton à contact nul : la page répond « E-mail de test : aucune désinscription n'est enregistrée ».

### 12. Activités (`interactions`)

Types ajoutés **en fin** de la liste `INTERACTION_TYPES_RESERVED` : `email_clicked` (lot 2), `email_bounced`, `email_unsubscribed`, `email_resubscribed`, `consent_recorded`, `sequence_entered`, `sequence_exited` (lot 3) : **une seule migration du CHECK `interactions_type_ck`** couvre les trois lots (l'ordre de la liste détermine le texte du CHECK, d'où l'ajout en fin).

| Type | `content` | `metadata` (aucune adresse, aucun nom) |
|---|---|---|
| `email_sent` | objet **non résolu** de la Campagne | `campaignId`, `messageId`, `transport` (`simulated` / `resend`) |
| `email_bounced` | — | `campaignId`, `messageId`, `bounceType: "Permanent"` |
| `email_unsubscribed` | — | `reason` (`link`, `one_click`, `complaint`), `campaignId`, `messageId` |
| `email_resubscribed` | — | `method: "link"` |
| `consent_recorded` | — | `method` (`quiz`, `api`, `attested`), `source`, `textVersion?`, `attestationId?`, `gated?: true` (quiz sous l'ancien texte : preuve écrite, statut resté `unknown`) |
| `email_clicked` (lot 2) | — | `campaignId`, `messageId`, `link` (URL de destination) |

`email_sent` est écrit **par lots**, dans la transaction qui passe les messages à `sent`. `consent_recorded` n'est écrit qu'aux **transitions** de statut (pas à chaque repassage d'un contact déjà valide). Un test n'écrit aucune Activité. `createdBy` : `null` pour le système, l'admin pour une attestation.

### 13. Rendu des e-mails

- **Blocs** (schéma Zod `src/server/schemas/email-content.ts`, au plus 50 blocs, version 1) : `heading`, `text` (paragraphes et listes à puces, empans `{ text, bold?, italic?, href? }` plus la variable `{ variable: "firstName" }`), `button` (libellé ≤ 40, `url`), `divider`, `logo`. Pas de HTML, pas de Markdown. **Liens** : `new URL()`, protocole `http:` ou `https:` seulement, pas d'identifiants dans l'URL (`user:pass@`), 2 000 caractères au plus ; tout autre schéma (`javascript:`, `data:`, `mailto:`) est refusé à l'enregistrement **et** ignoré au rendu (défense en profondeur).
- **Variable prénom** : insérée par bouton, jamais tapée ; `firstNameFallback` (≤ 40) par Campagne. Résolue par une fonction pure testée : prénom du contact, sinon valeur de remplacement, sinon vide, avec nettoyage de la ponctuation (« Bonjour , » devient « Bonjour, »). L'objet admet **seulement** le jeton `{{prenom}}` ; tout autre `{{…}}` est refusé à l'enregistrement : aucun message ne part avec une variable visible.
- **Rendu** : React Email, composant `CampaignEmail.tsx` (une mise en page de marque unique : nom, couleur et logo du Profil de marque, 600 px, polices sûres, `color-scheme` clair et sombre), HTML **échappé par React** (jamais `dangerouslySetInnerHTML`), alternative texte générée. Texte d'aperçu masqué en tête. Le **pied de page légal est ajouté par la mise en page, pas par un bloc** : raison sociale et adresse (`email_settings`), raison de la réception (« Vous recevez cet e-mail car vous avez accepté de recevoir nos messages ; <source du consentement> »), lien de désinscription, mention du suivi des clics. Rien dans le contenu ne peut le retirer ou le masquer. L'aperçu de l'éditeur et l'e-mail de test passent par **le même rendu**.
- **Logo** : `/api/brand/logo` exige une session ; un e-mail a besoin d'une URL publique. Nouvelle route publique `GET /api/public/brand/[workspaceId]/logo?v=<logoUpdatedAt>` (sous le préfixe public existant, cache public, 404 sans logo, aucune autre donnée du Profil exposée). Le `workspaceId` (UUID) apparaît dans l'URL du logo : acceptable, le logo d'un expéditeur est public par nature.
- **En-têtes** : `From` = `"<nom affiché>" <EMAIL_FROM_ADDRESS>`, `Reply-To`, `List-Unsubscribe`, `List-Unsubscribe-Post`. Objet : retours à la ligne retirés avant envoi. Alerte de poids (~100 Kio de HTML, coupure de Gmail) dans l'éditeur, non bloquante.

### 14. Rôles et droits

`can(role, action)` (`src/server/services/permissions.ts`) gagne **une action** : `send` (admin seulement) pour **lancer, annuler et renvoyer les échecs** d'une Campagne. Le reste s'appuie sur l'existant : rédiger, tester, dupliquer, « Ajouter à une campagne » = `write` (admin, éditeur) ; supprimer une Campagne = `delete` ; Paramètres > Expéditeur, plafonds, attestation de consentement en masse = `configure` (admin) ; consulter = `read` (les trois rôles). La lecture seule n'envoie rien, même de test. La Server Action de lancement vérifie `send` **après** le contexte workspace et Zod (ordre de `security.md` §1).

### 15. Sécurité

- `workspace_id` sur les sept tables neuves ; clés étrangères composites `(workspace_id, id)` vers `contacts` et `email_campaigns` : **la base refuse** un message, une sélection ou un événement qui mélangerait deux workspaces. Toute requête filtre `workspace_id` dans la requête elle-même ; `select` explicite (jamais de ligne complète de contact ni de `rendered` hors consultation).
- **Pas d'injection HTML** : aucune route n'accepte du HTML ; React échappe ; liens `http(s)` ; nom d'expéditeur, objet et adresse validés contre CR/LF.
- **Fuite entre workspaces** : jeton signé (charge `workspace_id` + `contact_id`) rejoué sur un autre workspace est impossible (HMAC) ; webhook : workspace pris sur le message ; la corrélation par `provider_message_id` (unique global) ne permet pas de cibler un autre workspace puisque l'effet s'applique à la ligne trouvée, dont le workspace est celui d'origine.
- **Journaux** : identifiants (workspace, campagne, message), codes, compteurs ; **jamais** d'adresse, de nom, d'objet, de contenu, de jeton ni de charge de webhook. Actions sensibles journalisées : lancement, annulation, suppression de Campagne, attestation, changement de plafond.
- **Secrets** : `RESEND_API_KEY`, `RESEND_WEBHOOK_SECRET`, `EMAIL_TOKEN_SECRET`, `CRON_SECRET` jamais en base ni en `NEXT_PUBLIC_*`.
- **Abus** : limitation de débit sur la page et l'action de désinscription (par IP), sur les échecs de signature du webhook, et plafonds d'envoi ; `/api/cron/*` refuse sans secret.
- **RGPD** : le consentement a une preuve (date, source, version, texte dans l'Activité) ; la désinscription est immédiate (envois en attente annulés) ; la suppression d'un contact supprime messages, sélections et événements en cascade ; l'attestation engage l'admin et garde une pièce ; les ouvertures sont désactivées par défaut (réglage workspace **et** domaine Resend).

### 16. Variables d'environnement (à ajouter dans `.env.example` par `devops`, aucune valeur réelle)

| Variable | Rôle | Défaut / règle |
|---|---|---|
| `EMAIL_TRANSPORT` | `simulated` \| `allowlist` \| `resend` | `simulated` si absente ; `allowlist` permis en production pendant la bêta (amendement du 2026-12-10) |
| `RESEND_API_KEY` | clé d'API Resend | absente : repli simulé + avertissement |
| `RESEND_WEBHOOK_SECRET` | secret de signature (`whsec_…`) | absent : le webhook répond 503 |
| `EMAIL_FROM_ADDRESS` | adresse d'envoi sur le domaine vérifié (ex. `envoi@mail.<domaine>`) | requise pour `resend` ; simulé : valeur de repli `envoi@mail.invalid` |
| `EMAIL_ALLOWLIST` | adresses ou `@domaine` autorisés en mode `allowlist` (séparées par des virgules) | vide = tout simulé |
| `EMAIL_TOKEN_SECRET` | clé HMAC des liens de désinscription | ≥ 32 caractères, requise dès qu'un message est rendu |
| `CRON_SECRET` | secret du traitement planifié (`Authorization: Bearer`) | absent : route fermée |
| `EMAIL_DAILY_LIMIT_MAX` / `EMAIL_MONTHLY_LIMIT_MAX` | bornes de la plateforme sur les plafonds du workspace | 500 / 10 000 (à ajuster au plan Resend) |
| `BETTER_AUTH_URL` (existante) | base des URLs absolues (désinscription, logo) | réutilisée, pas de nouvelle variable |

### 17. Stratégie de test (aucun réseau)

Vitest d'intégration sur `blm_test` avec `FakeTransport` ; initialisation qui fait échouer tout `fetch` sortant ; horloge injectable (`now`) pour le plafond et les attentes. Couverture exigée (détail dans la spec §11) : éligibilité (chaque état, parité fonction/SQL), transitions de consentement, lots et unicité sur 250 destinataires avec relance et interruption, réessais, plafond et étalement, reprise d'un lot `sending`, jeton (falsifié, autre workspace, rejeu), webhook (signature absente / invalide / horodatage ancien / rejeu / message inconnu), rendu (liens, variable, échappement), isolation inter-workspace, journaux sans donnée personnelle, rôles. Playwright : rédiger, tester, envoyer en simulé, voir l'Activité, se désinscrire depuis le message simulé. Un envoi réel vers les adresses de test de Resend (livré, rebond, plainte) est une **recette de préproduction**, pas un test automatique.

## Alternatives écartées

- **Colonne `consent_status` calculée uniquement depuis `consent_at` et des dates** (sans colonne d'état) : les lignes existantes à `consent_at` de quiz deviendraient valides sans que l'utilisateur l'ait confirmé (décision 1), et chaque requête devrait recomposer la règle.
- **Table d'historique de consentement par contact** : doublon du fil d'Activités (déjà daté, signé, filtrable) ; seule l'attestation en masse a besoin d'une pièce propre.
- **Jetons de désinscription stockés en base** (aléatoires) : une table de plus (millions de lignes à terme), une lecture par clic, rien de gagné ; un jeton signé est suffisant puisque l'effet est idempotent et que la révocation unitaire n'a pas d'usage.
- **Désinscription par simple `GET`** : désinscriptions fantômes par les passerelles de sécurité (voir §11).
- **Compter les messages envoyés pour le plafond** : course entre exécuteurs simultanés ; la réservation atomique est aussi simple.
- **File par service externe (Upstash, Inngest, SQS) ou worker dédié** : infrastructure et coût en plus pour 500 messages par jour ; la table et le cron suffisent et s'étendent (la même table sert les Séquences).
- **Clé étrangère sur `target_segment_id`** : voir §5.
- **`svix` en dépendance** : trente lignes de `node:crypto` testées par vecteurs ; une dépendance de moins à surveiller.
- **Stocker le HTML rendu de chaque message** : volumineux ; le rendu est déterministe et relu depuis le contenu figé ; seul le simulé le conserve.
- **Webhook traitant d'abord, vérifiant ensuite** : interdit par `security.md` §5.

## Conséquences

- **Une migration est nécessaire** (`0005_envoi_emails` : 7 tables ; 6 colonnes, 4 CHECK, 1 clé étrangère et 1 index sur `contacts` ; remplacement d'un CHECK sur `interactions`) ; plan et retour arrière : spécification §9. À passer par `/migrate-db` après accord de l'utilisateur. Le schéma Drizzle et les constantes sont **déjà écrits** (additif, `tsc` vert) ; rien n'est généré ni appliqué.
- **Toutes les lignes de `contacts` deviennent `unknown`** : aucun contact ne reçoit rien tant que l'admin n'a pas attesté ou que les nouveaux consentements n'arrivent. C'est voulu (décision 1).
- Le service de consentement devient le **seul** chemin d'écriture des colonnes `consent_*` : l'upsert de contact (`contacts.ts`), le quiz (`public-quiz.ts`) et l'API doivent lui déléguer (modifications d'application listées dans la spec §10).
- Écart au PRD §4.2 (désinscription en deux temps) et ajout de `quiz_consent_reviewed_at` : consignés, à valider.
- Coût de l'abstraction : une interface de transport et un faux ; bénéfice : zéro appel réseau en test et en local.
- Le plafond de 500 par jour est une propriété du domaine neuf ; le relever est une modification de réglage (`email_settings`, `EMAIL_*_LIMIT_MAX`), pas de code.
- Les valeurs du plan Resend (envois par mois, requêtes par seconde) et la fréquence permise du cron selon le plan Vercel sont **inconnues** à la date de cette conception.

## Points à faire valider (recommandations de l'architecte entre parenthèses)

1. **Désinscription en deux temps depuis le pied de page** (un bouton sur la page publique), le un clic de la messagerie restant immédiat (oui : sinon les antivirus et passerelles désinscrivent des gens à leur insu ; écart léger au PRD §4.2 qui disait « directement »).
2. **Porte du texte de consentement du quiz** : un quiz n'accorde un consentement valide que s'il est publié après la date où l'admin a confirmé avoir revu le texte (oui : une colonne, et l'engagement « pas d'envoi sous l'ancien texte » devient une règle du système plutôt qu'une consigne).
3. **Paquets et plan Vercel** : installer `@react-email/components` et `resend` (sans `svix`) ; cron `*/5 * * * *` sur Vercel Pro, **ou** plan Hobby avec exécution immédiate après « Envoyer » plus GitHub Action toutes les 5 minutes (recommandé : confirmer le plan Vercel ; la conception fonctionne dans les deux cas, à 500 par jour une seule exécution quotidienne suffit à vider le plafond).

---

## Amendement du 2026-12-02 (revue QA)

- **§3 consentement, méthode « api »** : l'API (`POST /api/contacts`, y compris pour un éditeur) ne remet **jamais** un contact `withdrawn` à `granted`, même avec une date postérieure au retrait (PRD §4.5). Seuls un nouveau consentement explicite du contact (case cochée d'un quiz) ou « Se réabonner » le peuvent. `unknown → granted` par l'API reste permis (contrat de capture des modules, tracé par une Activité `consent_recorded`).
- **§11 désinscription, limitation de débit** : trois compteurs séparés par IP : affichage de la page (300), boutons « Me désinscrire » / « Se réabonner » (30), POST « un clic » RFC 8058 (3000, le jeton HMAC authentifie déjà la demande).
- **§8 webhook** : corps de plus de 256 Ko refusé (413) avant toute lecture.

## Amendement du 2026-12-02 (épic 3.4)

- **§8.6 clics et ouvertures** : le webhook ne se contente plus de conserver l'événement. Le premier clic d'un message pose `first_clicked_at` et écrit l'Activité `email_clicked` (une seule par contact et par campagne, quel que soit le lien) ; la première ouverture pose `first_opened_at` (ouvertures ignorées si `track_opens` est faux).
- **§8 / §12 lien cliqué** : `email_events.data.link` est assaini à l'écriture (`sanitizeClickLink`) : seul `http(s)` sous la forme origine + chemin est conservé, sans requête ni fragment (le pied de page contient le jeton de désinscription), caractères de contrôle encodés, 500 caractères au plus ; tout le reste devient `null`. L'Activité `email_clicked` n'écrit pas le lien dans son `metadata`. Les « liens les plus cliqués » regroupent donc les variantes d'un même chemin.
- **Statistiques** : taux calculés sur les délivrés, plafonnés à 100 % ; les messages du transport simulé sont exclus des totaux en production seulement (PRD de phase §6.1).

## Amendement du 2026-12-02 (épic 3.3 Modèles réutilisables, conception)

**Statut de l'amendement** : **Accepté** le 2026-12-03 (les 5 points de `docs/phases/phase-3-spec-technique.md` §12.7 validés par l'utilisateur, recommandations retenues). Migration `0006_modeles_emails` générée et appliquée sur `blm_dev` et `blm_test` le 2026-12-03.
**Pourquoi un amendement et pas un ADR 009** : la décision était annoncée par cet ADR (§5 « Prêt pour le lot 2 » : table `email_templates` + colonne `template_id` additive) et réutilise tel quel son modèle de contenu (§13), ses règles d'isolation (§15) et ses droits (§14) ; elle n'introduit aucun principe nouveau. Un ADR distinct est réservé au moteur de Séquences (3.1), décision de nature différente (états, horloge).

### 18. Modèles (`email_templates`)

- **Contenu d'un Modèle** : `name` (1 à 120, obligatoire, nom interne), `subject` (même règle que la Campagne : ≤ 200, sans retour à la ligne, seule variable `{{prenom}}`, vide permis), `preview_text` (≤ 150, facultatif), `content` (**même document de blocs que la Campagne**, validé par **le même** `emailContentSchema`, version 1, `firstNameFallback` compris). **Pas de description** ni de catégorie au lot 2 (le nom et la silhouette suffisent ; colonne additive plus tard si besoin). **Jamais de ciblage, de destinataires ni d'apparence de marque** : un Modèle est du contenu ; la marque (logo, couleur) est celle du Profil de marque **au moment du rendu**.
- **Version du schéma de contenu** : la colonne `content` partage la version de la Campagne (`version: 1`). Toute future version 2 devra migrer **les deux tables** (Campagnes en brouillon et Modèles) ; un Modèle illisible (`parseStoredEmailContent` → `null`) ne peut pas être utilisé (`VALIDATION`, « Ce Modèle n'est plus lisible »).
- **Copie à l'usage, jamais de lien vivant** : « Enregistrer comme Modèle » **copie** objet, texte d'aperçu et contenu de la Campagne ; « Utiliser un Modèle » **copie** le Modèle dans un nouveau brouillon (nom de la Campagne = nom du Modèle, ciblage vide). Modifier, renommer ou supprimer un Modèle **ne touche jamais** une Campagne, et inversement. Un Modèle sans aucun bloc n'est pas enregistrable.
- **Comptage des utilisations** : colonne `email_campaigns.template_id uuid NULL`, posée **seulement** par « Utiliser un Modèle ». Compteur **calculé** (`count(*)` groupé par `template_id`, filtré par `workspace_id`, index dédié), **pas de colonne dénormalisée** : volume minuscule (≤ 100 Modèles, quelques centaines de Campagnes), aucune dérive possible. Définition affichée : « utilisé dans N campagnes » = Campagnes **existantes** créées depuis ce Modèle, tous statuts (brouillon compris). Supprimer une Campagne la retire du compte ; **« Dupliquer » ne reprend pas `template_id`** (c'est une réutilisation de la Campagne, pas du Modèle).
- **Clé étrangère composite, sans `SET NULL`** : `(workspace_id, template_id) → email_templates (workspace_id, id)`, `ON DELETE NO ACTION`, `MATCH SIMPLE` (non évaluée quand `template_id` est nul). La **base refuse** qu'une Campagne pointe vers le Modèle d'un autre workspace (même garantie que §15). `ON DELETE SET NULL` composite est exclu (il mettrait aussi `workspace_id` à nul, voir §5) ; la variante PostgreSQL 15+ `SET NULL (template_id)` n'est pas exprimable dans le schéma Drizzle (SQL retouché à la main, dérive du snapshot) : écartée. La suppression d'un Modèle **détache** donc ses Campagnes dans la même transaction (`UPDATE email_campaigns SET template_id = NULL … WHERE workspace_id AND template_id`, en conservant leur `updated_at`), puis supprime le Modèle. `NO ACTION` (et non `restrict`) : la suppression d'un workspace, qui efface Modèles et Campagnes en cascade dans la même instruction, n'est pas bloquée (vérifié après migration).
- **Rôles** (`can()` existant, aucune action nouvelle) : consulter la liste = `read` (les trois rôles) ; enregistrer comme Modèle, utiliser, renommer = `write` (admin, éditeur) ; supprimer = `delete` (admin), comme pour une Campagne. La lecture seule voit la liste sans bouton.
- **Nom unique par workspace, sans tenir compte de la casse** (index unique `(workspace_id, lower(name))`, comme les Segments) : `NAME_TAKEN` ; évite deux « Newsletter mensuelle » indiscernables dans le choix d'un Modèle.
- **Limites** : 100 Modèles par workspace (`EMAIL_TEMPLATES_MAX`, contrôlé par le service dans la transaction d'insertion ; un dépassement de quelques unités sous écritures simultanées est toléré : quota d'usage, pas une frontière de sécurité) ; taille bornée par le schéma de contenu (50 blocs, longueurs de champs), comme une Campagne.
- **Isolation** : tout identifiant (`campaignId`, `templateId`) est relu **dans** le workspace du contexte ; inconnu ou étranger = `NOT_FOUND` (même réponse). Le comptage filtre `workspace_id` des deux côtés.
- **Activités** : **aucune**. Un Modèle n'est pas une action sur un contact (CLAUDE.md §3 ne s'applique pas). Journal structuré seulement : `email.template.created`, `email.template.deleted` (identifiants, jamais le contenu).
- **Suppression** : définitive (pas de corbeille), admin, confirmation qui annonce « utilisé dans N campagnes : elles ne seront pas modifiées ».
- **Édition du contenu d'un Modèle : non au lot 2** (renommer et supprimer seulement). Pour changer un Modèle : l'utiliser, modifier la Campagne, l'enregistrer comme nouveau Modèle, supprimer l'ancien. Un éditeur de Modèle (ou « Remplacer le contenu de ce Modèle ») est additif et sans migration.
- **Hors périmètre** : catégorie ou type (« Transactionnel », « Séquence »), Modèles fournis par défaut, partage entre workspaces, dossiers, vignette image, création d'un Modèle vierge (« Nouveau modèle » de la maquette), éditeur de Modèle. **Prêt pour le lot 3** : une étape de Séquence pourra être créée depuis un Modèle par sa propre colonne `template_id` additive ; le compteur l'additionnera.

---

## Amendement du 2026-12-03 (épic 3.3, Modèles de départ)

**Statut de l'amendement** : **Accepté** le 2026-12-03 (décision de l'utilisateur ; conception par l'agent `architect`, détail dans `docs/phases/phase-3-spec-technique.md` §12 bis).
**Ce qui change par rapport au §18** : le point « Modèles fournis par défaut » de la liste **Hors périmètre** est levé, **pour ce cas seulement** : des Modèles de départ **définis dans le code**. Le reste du §18 (table `email_templates`, compteur, clé étrangère, nom unique, limite de 100, pas d'édition) est inchangé ; catégories, partage entre workspaces et éditeur de Modèle restent hors périmètre.

### 19. Modèles de départ (fournis par la plateforme)

- **Où ils vivent** : constantes typées dans `src/server/email/starter-templates.ts`, **communes à tous les workspaces**. **Aucune table, aucune migration, aucune écriture en base** pour les définir ou les lister. Chaque Modèle de départ = `{ key, name, description, subject, previewText, content }`, avec un `content` au **même format** que celui d'une Campagne (`EmailContent`, version 1) et validé par **les mêmes schémas Zod** (`emailContentSchema`, `emailSubjectSchema`, `emailPreviewTextSchema`, `campaignNameSchema` pour le nom) dans un test : un Modèle de départ invalide fait échouer la CI, jamais l'application.
- **Clé stable** : `starter:<slug>` (ex. `starter:newsletter-mensuelle`), minuscules, chiffres et tirets. La clé ne change jamais une fois publiée (elle peut apparaître dans les journaux) ; un Modèle de départ retiré disparaît simplement de la liste.
- **Utiliser = copier** : `createCampaignFromStarterAction({ starterKey })` crée un brouillon exactement comme `createCampaignFromTemplate` (nom de la Campagne = nom du Modèle de départ, objet, texte d'aperçu et contenu copiés, ciblage vide), mais **`template_id` reste nul** : la clé étrangère composite du §18 ne peut pointer que vers une ligne de `email_templates` du workspace. Un Modèle de départ ne se **modifie**, ne se **renomme** ni ne se **supprime** ; pour avoir sa variante, on l'utilise, on adapte la Campagne, puis « Enregistrer comme Modèle » (chemin existant, aucune collision de nom : les Modèles de départ ne sont pas dans `email_templates`).
- **Pas de compteur d'utilisations** : aucune colonne `starter_key` (elle exigerait une migration pour une information sans usage au MVP). Seul un journal structuré `email.starter.used` (`workspaceId`, `userId`, `starterKey`, `campaignId`) est écrit. Si un compteur devient utile, une colonne `email_campaigns.starter_key text NULL` est additive.
- **Rôles** (`can()` existant, aucune action nouvelle) : voir les Modèles de départ = `read` (les trois rôles ; la lecture seule voit la section sans bouton) ; « Utiliser » = `write` (admin, éditeur).
- **Garde-fou « emplacement à remplacer »** (s'applique à **toute** Campagne, pas seulement à celles issues d'un Modèle de départ) : les textes des Modèles de départ contiennent des emplacements visibles du type `[Date de l'atelier]`, et leurs boutons pointent vers une adresse réservée qui ne mène nulle part. **Aucun e-mail réel ne part tant qu'il en reste un.**
  - **Motif texte** : un `[`, puis 1 à 200 caractères sans `[`, `]` ni retour à la ligne, **dont au moins une lettre**, puis un `]` (`/\[([^\[\]\r\n]{1,200})\]/gu` + présence de `\p{L}`). `[1]`, `[]`, `[ ]` ne comptent pas.
  - **Où** : objet, texte d'aperçu, valeur de remplacement du prénom, titres, chaque paragraphe et chaque élément de liste (empans de texte **mis bout à bout** avant la recherche : un emplacement à moitié en gras est détecté), libellé de bouton. Pas le nom de la Campagne (interne, jamais envoyé).
  - **Liens à remplacer** : tout lien (URL de bouton ou `href` d'un empan) dont l'hôte se termine par **`.invalid`** (domaine réservé par la RFC 2606 et la RFC 6761, qui ne peut jamais exister). Les Modèles de départ utilisent `https://lien-a-remplacer.invalid/<objet-du-lien>` : c'est une URL `https` valide pour le schéma Zod (l'enregistrement automatique du brouillon continue de fonctionner, ce que ferait échouer un lien vide), mais **aucune adresse réelle n'est inventée**.
  - **Bloquant au lancement** : `launchIssues` (serveur, arbitre) ajoute ces problèmes ; `launchCampaign` refuse donc (`VALIDATION`, `reason: "launch_blocked"`) sans créer aucun message. **Affiché** dans la liste « points à corriger avant l'envoi » de l'éditeur (`draftIssues`, même fonction pure partagée, même texte).
  - **E-mail de test : permis**. Il part vers la seule adresse de l'utilisateur, objet préfixé « [TEST] », et sert justement à relire : il n'est pas bloqué (la liste des problèmes de l'éditeur reste visible).
  - **Faux positifs assumés** : un texte légitime entre crochets (« [Offre limitée] ») bloque aussi le lancement ; le message invite à remplacer ou retirer les crochets. Échec sûr (security.md) plutôt qu'un envoi raté à toute une liste. Une Campagne déjà lancée n'est pas concernée (contenu figé). Les Séquences (lot 3) devront appliquer le même contrôle à l'activation.
- **i18n** : les textes sont en français dans le fichier ; la structure est prête (`getStarterTemplates(locale = "fr")` lit une table par langue, la clé est indépendante de la langue). Une autre langue = un nouvel ensemble de constantes de mêmes clés, pas de changement de schéma.
- **Évolution** : ajouter, corriger ou retirer un Modèle de départ est une **PR de code** (constante + test qui la valide), sans migration ni action de l'utilisateur. Une Campagne déjà créée depuis un Modèle de départ n'est jamais modifiée (copie, pas de lien vivant).
- **Activités** : aucune (comme §18).

## Amendement du 2026-12-05 (hébergement Coolify, ADR 010)

Vercel est abandonné au profit d'un hébergement Docker via Coolify (ADR 010, statut « Proposé »). Pour le **§10** seulement : les déclencheurs 1 (Vercel Cron) et 3 (GitHub Action `.github/workflows/email-dispatch.yml`, supprimée) sont remplacés par une **tâche planifiée Coolify** qui appelle la même route `GET /api/cron/email-dispatch` en interne (`http://127.0.0.1:3090`) avec `Authorization: Bearer <CRON_SECRET>`, toutes les 5 minutes (fréquence à valider, ADR 010 point 2). Le déclencheur 2 (`after()`) reste valide en serveur Node. La route, son secret, l'exécuteur `dispatchEmails`, `SKIP LOCKED`, les plafonds et l'idempotence ne changent pas. Le point 3 « Paquets et plan Vercel » est sans objet pour la partie Vercel. Détail : ADR 010 §5.

## Amendement du 2026-12-10 — mode `allowlist` en production pendant la bêta

**Décision de l'utilisateur** (option a, 2026-12-10). Le §16 refusait `EMAIL_TRANSPORT=allowlist` en production. Pendant la
bêta (V1), ce mode est **permis** : c'est le plus sûr pour les premiers essais sur le serveur, puisque seules les adresses de
`EMAIL_ALLOWLIST` reçoivent un vrai e-mail et que toutes les autres restent simulées.
- **Garde-fous** : au démarrage du conteneur, le mode exige `RESEND_API_KEY`, `EMAIL_FROM_ADDRESS` et une `EMAIL_ALLOWLIST`
  non vide (sinon le serveur ne démarre pas) ; un journal `startup.email_allowlist_mode` (niveau `warn`, nombre d'entrées
  seulement, jamais les adresses) le signale à chaque démarrage.
- **Sortie** : avant d'ouvrir l'envoi aux vrais contacts de Medo, passer à `EMAIL_TRANSPORT=resend` (procédure dans
  `docs/DEPLOIEMENT_COOLIFY.md`). Le reste du §16 et l'ADR 010 sont inchangés.

