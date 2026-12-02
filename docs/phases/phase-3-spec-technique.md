# Phase 3 — Email Marketing Automation — Spécification technique (lot 1 : épics 3.6, 3.5, 3.2)

**Statut :** proposée le 2026-12-01 par l'agent `architect`, **ADR 008 proposée** (les 3 points de sa fin restent à valider avant la migration). **Une migration `0005_envoi_emails`, non générée.**
**Documents liés :** `docs/phases/phase-3-prd.md` (règles et critères, qui font foi), `docs/adr/008-envoi-emails.md` (décisions et alternatives), `docs/TASKS.md` (backlog Phase 3), `docs/phases/phase-2-spec-technique.md` (modèle de structure), `docs/phases/phase-1-spec-technique.md` (conventions).
**Schéma Drizzle :** `src/db/schema/consent-attestations.ts`, `email-settings.ts`, `email-campaigns.ts`, `email-messages.ts`, colonnes ajoutées à `contacts.ts` ; constantes dans `src/db/constants.ts`.
**Hors lot 1 mais prévu par le modèle :** statistiques (3.4 : colonnes `first_clicked_at`, `first_opened_at`, table `email_events`), Modèles (3.3 : table et colonne additives), Séquences (3.1 : tables additives, `campaign_id` de `email_messages` relâché), « Programmer » (`scheduled_at`, statut `scheduled`).

> Conventions inchangées : identifiants anglais, interface et URLs en français, `workspace_id` sur toute table métier, clés étrangères composites `(workspace_id, id)`, valeurs énumérées en `text` + CHECK généré depuis `src/db/constants.ts`, `select` explicite, `Result` de `src/lib/result.ts`, Server Actions via `runAction`, `getWorkspaceContext()` d'abord.

## 1. Périmètre

Réglages d'envoi (Expéditeur, identité légale, plafonds), modèle de consentement et règle d'éligibilité, attestation en masse, désinscription publique, rebond et plainte, Campagnes (brouillon, ciblage à quatre modes, récapitulatif, lancement figé, annulation, renvoi des échecs, duplication, e-mail de test), file d'envoi et traitement planifié, transports simulé / liste d'autorisation / Resend, webhook Resend signé, Activités. Hors périmètre du lot 1 : clics et statistiques (3.4), Modèles (3.3), Séquences (3.1), « Programmer » (coupable), double opt-in, images importées, HTML libre.

## 2. Schéma de données

| Table | Rôle | Colonnes clés | Contraintes et index |
|---|---|---|---|
| `email_settings` | Réglages d'envoi, 1-1 workspace | PK `workspace_id`, `sender_name`, `reply_to_email`, `legal_name`, `legal_address`, `daily_limit` (500), `monthly_limit` (10 000), `track_opens` (faux), `quiz_consent_reviewed_at` | CHECK nom sans CR/LF/chevron/guillemet (1-80), adresse de réponse normalisée, longueurs, `1 <= daily <= 100000`, `monthly >= daily` |
| `consent_attestations` | Pièce d'une attestation en masse | `statement_text`, `statement_version`, `proof_reference` (obligatoire), `scope_label`, `contact_count`, `created_by` | unique (`workspace_id`, `id`) cible de la clé de `contacts` ; CHECK longueurs ; index (`workspace_id`, `created_at` desc) |
| `email_campaigns` | Campagne | `name`, `subject`, `preview_text`, `content` jsonb, `status` (`draft`, `scheduled`, `sending`, `sent`, `cancelled`), `target_mode`, `target_segment_id` (**sans FK**), `target_tag_ids uuid[]`, `target_label`, `recipient_count`, `excluded_counts` jsonb, `brand_snapshot` jsonb, `scheduled_at`, `launched_at/by`, `completed_at`, `cancelled_at`, `created_by` | unique (`workspace_id`, `id`) ; CHECK objet sans CR/LF ≤ 200, aperçu ≤ 150, `content` objet, statut, mode, ≤ 20 Étiquettes, ciblage requis hors brouillon, `launched_at` si en cours ou envoyée, `cancelled_at` si annulée ; index (`workspace_id`, `status`, `updated_at` desc) et (`workspace_id`, `created_at` desc) |
| `email_campaign_selection` | Liste fixe d'une Campagne en mode `selection` | PK (`campaign_id`, `contact_id`) | FK composites `cascade` vers Campagne et contact ; index (`workspace_id`, `contact_id`) |
| `email_messages` | Destinataire, message et file | `campaign_id`, `contact_id` (null pour un test), `kind` (`campaign`, `test`), `status` (10 valeurs), `dedupe_key`, `to_email` (test seulement), `transport`, `provider_message_id`, `dispatch_batch_id`, `attempts`, `next_attempt_at`, `locked_at`, `skip_reason`, `last_error_code`, `rendered` jsonb (simulé), dates d'étape, `first_clicked_at`, `first_opened_at`, `unsubscribed_at` | **unique (`workspace_id`, `dedupe_key`)** ; unique partiel `provider_message_id` ; FK composites `cascade` vers Campagne et contact ; CHECK : motif présent ⇔ `excluded`/`skipped`/`cancelled`, test ⇔ sans contact et avec adresse, `attempts` 0 à 3, envoyé ⇒ date et transport, `sending` ⇒ verrou et lot ; index file (`next_attempt_at` où `queued`), reprise (`locked_at` où `sending`), (`workspace_id`, `campaign_id`, `status`), (`workspace_id`, `contact_id`) |
| `email_events` | Événements de webhook (idempotence, statistiques) | `message_id`, `provider_event_id`, `type`, `occurred_at`, `data` jsonb retenu | **unique (`provider_event_id`)** ; FK composite `cascade` vers message ; index (`workspace_id`, `message_id`) et (`workspace_id`, `type`, `occurred_at`) |
| `email_usage` | Plafonds réservés | PK (`workspace_id`, `kind` `day`/`month`, `period_start`), `reserved_count` | CHECK compteur ≥ 0, début de mois = jour 1 |
| `contacts` (modifiée) | Consentement et joignabilité | `consent_status` (`unknown` par défaut), `consent_text_version`, `consent_attestation_id`, `consent_withdrawn_at`, `consent_withdrawn_reason`, `unreachable_at` | CHECK statut, motif, cohérence (retiré ⇔ date et motif ; valide ⇒ preuve), version ≥ 1 ; FK composite `restrict` vers `consent_attestations` ; index (`workspace_id`, `consent_status`) |
| `interactions` (CHECK remplacé) | Activités | 7 types ajoutés en fin de liste : `email_clicked`, `email_bounced`, `email_unsubscribed`, `email_resubscribed`, `consent_recorded`, `sequence_entered`, `sequence_exited` | `interactions_type_ck` régénéré |

`email_sent` existe déjà dans le CHECK. Aucune table existante n'est supprimée ni vidée.

## 3. Consentement et règle d'éligibilité

Fichiers à créer par `backend` : `src/lib/marketing-eligibility.ts` (fonctions pures : `resolveMarketingState`, `isEligible`, `exclusionReason`), `src/server/services/marketing-eligibility.ts` (`eligibleCondition(workspaceId)`, `marketingStateSql(...)`, décomptes par état et par motif), `src/server/services/consent.ts` (`recordConsentInTx`, `withdrawConsentInTx`, `resubscribeInTx`, `attestConsent`).

- **État** : `unsubscribed` (`consent_status = 'withdrawn'`) > `unreachable` (`unreachable_at` non nul) > `unknown` > `valid`. **Éligible** = `valid` et adresse valide. Motif d'exclusion = l'état, dans l'ordre `unsubscribed`, `unreachable`, `unknown_consent`, plus `invalid_email`.
- **`recordConsentInTx(tx, ctx, contactId, input)`** : `input` = `{ method: 'quiz' | 'api' | 'attested', at, source, textVersion?, attestationId?, gated? }`. Verrouille la ligne du contact, applique la table de transitions de l'ADR 008 §3, écrit `consent_at`, `consent_source`, `consent_text_version`, efface les colonnes de retrait lors d'un retour de `withdrawn` (date **strictement postérieure** à `consent_withdrawn_at`), écrit `consent_recorded` **seulement si le statut change** ; `gated: true` écrit la preuve et l'Activité sans changer le statut.
- **`withdrawConsentInTx(tx, workspaceId, contactId, reason, origin)`** : `UPDATE … WHERE consent_status <> 'withdrawn' RETURNING` ; si rien n'est retourné, retour sans effet. Sinon : Activité `email_unsubscribed`, `email_messages.unsubscribed_at`, messages `queued` du contact → `cancelled` (`unsubscribed`).
- **`attestConsent(ctx, input)`** (droit `configure`) : Zod `{ scope: { kind: 'selection', contactIds } | { kind: 'filter', filters }, proofReference (1-500), acknowledged: true, expectedCount }` ; texte d'attestation et version = constantes serveur (`CONSENT_ATTESTATION_TEXT`, jamais lues du client) ; en UNE transaction : ligne `consent_attestations`, `UPDATE` en lot des contacts du périmètre dans le workspace dont `consent_status = 'unknown'` (les `granted` sont ignorés, les `withdrawn` exclus et comptés), une Activité par contact (`INSERT … SELECT`), `contact_count` = lignes réellement modifiées ; refus si `expectedCount` diffère. Un éditeur ou une lecture seule : `FORBIDDEN`.
- **Quiz** (`public-quiz.ts`, `captureContact`) : appelle `recordConsentInTx` avec `method: 'quiz'`, `textVersion = version.consentVersion`, `gated = !(quizConsentReviewedAt && version.createdAt > quizConsentReviewedAt)`. Case décochée : aucun appel.
- **API** (`POST /api/contacts`) : `consentAt` **et** `consentSource` présents (source obligatoire pour valoir consentement), `consentAt` non futur : `method: 'api'`.
- **Import** : n'écrit jamais `granted` (inchangé : `consentAt: null`). **Aucun chemin d'interface ne pose `granted` sur un `withdrawn`**.
- **Changement d'adresse d'un contact** : remet `unreachable_at` à `NULL` (même transaction que la mise à jour de l'e-mail).
- **Filtre « Consentement »** : `contactFiltersSchema` gagne `marketing: facet(z.enum(MARKETING_STATES))`, paramètre d'URL répétable `consent`, `buildContactFilterCondition` s'appuie sur `marketingStateSql` ; rétrocompatibilité des Segments identique à l'ADR 007 §6 (clé absente = `[]`, sans migration de données).

## 4. Contenu, variables et rendu

`src/server/schemas/email-content.ts` (Zod) :
```ts
type EmailContent = { version: 1; firstNameFallback: string /* ≤ 40 */; blocks: EmailBlock[] /* ≤ 50 */ };
type EmailBlock =
  | { id: string; type: 'heading'; text: string /* ≤ 150 */ }
  | { id: string; type: 'text'; items: Array<Paragraph | BulletList> } // empans { text, bold?, italic?, href? } | { variable: 'firstName' }
  | { id: string; type: 'button'; label: string /* ≤ 40 */; url: string /* http(s), ≤ 2000, sans identifiants */ }
  | { id: string; type: 'divider' }
  | { id: string; type: 'logo' };
```
- Contrôles bloquants au lancement (liste affichée comme les contrôles de publication du quiz) : nom, objet non vide, au moins un bloc, liens valides, Expéditeur complet, jeton `{{prenom}}` seul autorisé dans l'objet.
- `src/lib/email-variables.ts` (pure) : `resolveFirstName(firstName, fallback)` et `cleanPunctuation` (« Bonjour , » → « Bonjour, »), `resolveSubject(subject, firstName, fallback)`. Testée avec prénom vide, valeur vide, espaces, accents.
- `src/server/email/templates/CampaignEmail.tsx` (React Email) : une mise en page ; `LegalFooter` non paramétrable par le contenu ; `src/server/email/render.ts` : `renderCampaignEmail({ content, subject, previewText, contact | null, sender, brand, unsubscribeUrl, consentSource, isTest })` renvoie `{ subject, html, text, headers }` ; en test, objet préfixé `[TEST] `. Aperçu de l'éditeur = même fonction.
- `src/server/email/unsubscribe-token.ts` : `signUnsubscribeToken({ workspaceId, contactId, messageId })`, `verifyUnsubscribeToken(token)` (renvoie `null` si invalide, comparaison `timingSafeEqual`), clé `EMAIL_TOKEN_SECRET` (erreur si absente ou < 32 caractères : fail secure).
- Logo public : `GET /api/public/brand/[workspaceId]/logo` (réutilise `readBrandLogo` et `brandLogoResponse`, `Cache-Control: public, max-age=86400`, 404 sans logo).

## 5. Services, Server Actions et rôles

| Fichier | Contenu | Droit |
|---|---|---|
| `server/actions/email-settings.ts` | `getEmailSettings` (lecture), `updateEmailSettings` (Zod : nom, réponse, raison sociale, adresse, plafonds bornés par l'environnement, `trackOpens`), `confirmQuizConsentReview` | `read` ; `configure` |
| `server/actions/email-campaigns.ts` | `listCampaigns`, `getCampaign`, `createCampaign`, `updateCampaign` (brouillon seulement), `previewRecipients` (décomptes par motif, liste des exclus paginée), `sendTestEmail`, `duplicateCampaign`, `createCampaignFromSelection` (action groupée de la Liste, modes « cochés » et « tous les résultats »), `addContactsToCampaign` (fiche : brouillon existant ou nouveau), `launchCampaign`, `cancelCampaign`, `retryFailedMessages`, `deleteCampaign` | `read` ; `write` ; **`send`** (lancement, annulation, renvoi) ; `delete` |
| `server/actions/consent.ts` | `attestConsentAction` ; `getConsentOverview` (répartition réelle du panneau de la vue d'ensemble) | `configure` ; `read` |
| `server/services/email-campaigns.ts` | CRUD, `resolveCampaignRecipients`, `launchCampaignInTx` (ADR 008 §5), `cancelCampaign`, `retryFailed` | — |
| `server/services/email-dispatch.ts` | `dispatchEmails({ workspaceId?, deadlineMs, now })` | — (appelé par la route de cron et `after()`) |
| `server/services/email-usage.ts` | `reserveCapacity`, `releaseCapacity`, `getUsageSummary` | — |
| `server/services/email-webhook.ts` | `applyResendEvent(tx, event)` | — |
| `server/services/unsubscribe.ts` | `unsubscribeByToken`, `resubscribeByToken`, `describeToken` (état et adresse masquée) | public (jeton) |
| `server/email/transport.ts`, `transport-simulated.ts`, `transport-resend.ts`, `transport-allowlist.ts` | interface et trois implémentations | — |

**Droits** : ajouter l'action `send` (admin seulement) à `can()` (`src/server/services/permissions.ts`) et à son test ; tout le reste utilise `read` / `write` / `delete` / `configure`. Lecture seule : aucun envoi, même de test. Ordre de chaque action : `getWorkspaceContext()` → Zod → droit → ressource dans le workspace → logique → `revalidatePath()`.
**`sendTestEmail`** : destinataire = e-mail de l'utilisateur connecté (lu de la session, jamais de l'entrée), Expéditeur complet exigé, 1 emplacement de plafond, message `kind = 'test'` (aucune Activité, jamais compté dans les statistiques), rendu simulé renvoyé à l'écran en mode simulé ; limite : 10 tests par heure et par utilisateur (`consumeRateLimit`).
**`launchCampaign`** : voir ADR 008 §5 ; après la transaction, `after(() => dispatchEmails({ workspaceId }))`. Entrée : `{ campaignId, expectedRecipientCount }`.

## 6. Routes

| Route | Méthode | Accès | Rôle |
|---|---|---|---|
| `/api/webhooks/resend` | `POST` (405 sinon) | public, **signature Svix** | ADR 008 §8 ; `runtime = 'nodejs'` |
| `/api/cron/email-dispatch` | `GET` | public au proxy, **`Authorization: Bearer CRON_SECRET`** | `dispatchEmails` ; `maxDuration` explicite |
| `/api/public/email/unsubscribe/[jeton]` | `POST` | public (préfixe `/api/public/`) | un clic de la messagerie (RFC 8058) ; réponse 200 identique pour tout jeton |
| `/api/public/brand/[workspaceId]/logo` | `GET` | public | logo des e-mails |
| `/desinscription/[jeton]` | page | public | confirmation (un bouton), résultat, « Se réabonner » |

**Proxy** (`src/lib/auth-redirect.ts`, avec tests dans `auth-redirect.test.ts`) : ajouter `/desinscription/` à `PUBLIC_PAGE_PREFIXES` ; ajouter à une liste d'exceptions API les **chemins exacts** `/api/webhooks/resend` et `/api/cron/email-dispatch` (pas de préfixe large : le webhook Stripe de la Phase 6 aura son exception et son test). Tests : sans cookie, ces chemins passent ; `/api/cron/autre` et `/api/webhooks/stripe` restent en 401.
**Limitation de débit** (`rate-limit.ts`, `RATE_LIMITS` et `rateLimitKeys`) : `unsubscribe` (30 par fenêtre, par IP) pour la page, l'action et le POST ; `webhookInvalid` (30 par fenêtre, par IP) pour les échecs de signature ; `emailTest` (10 par heure, par utilisateur, fenêtre de 1 heure).
**En-têtes** de la page publique : `Cache-Control: no-store`, `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`.

## 7. File d'envoi, plafonds et reprise

Algorithme détaillé : ADR 008 §6, §7 et §10. Points de conception à respecter à l'implémentation :
- **Aucune transaction ouverte pendant un appel réseau** ; une transaction par étape (réservation, réclamation, résultat).
- **Réclamation** : `FOR UPDATE SKIP LOCKED` ; lot ≤ 100 ; reprise d'abord des lots `sending` périmés (verrou > 10 min) **en conservant leur `dispatch_batch_id`** (clé d'idempotence Resend `batch:<id>`).
- **Réessais** : attente 2 min puis 10 min ; troisième échec → `failed`. Erreur 4xx sur un lot : envoi unitaire de chaque message (clé `msg:<id>`). Conflit d'idempotence : `failed` (`idempotency_conflict`), jamais rejoué seul.
- **Plafond** : `effectiveDailyLimit = min(email_settings.daily_limit, EMAIL_DAILY_LIMIT_MAX)` (idem mois) ; jour et mois de **Paris** (helper `startOfParisDay` existant, ajouter `startOfParisMonth`) ; l'horloge est un paramètre (`now`) pour les tests.
- **Cadence** : ≥ 600 ms entre deux appels Resend ; budget de temps de l'exécution (50 s par défaut).
- **Fin de Campagne** et **purge** des messages simulés > 30 jours à la fin de chaque exécution.
- **Déclencheurs** : `after()` après le lancement, Vercel Cron `*/5 * * * *` (`vercel.json`, créé par `devops` ; plan à confirmer), GitHub Action de secours.
- **Journal** (`log`) : `email.dispatch.start/finish` avec compteurs, `email.batch.retry`, `email.batch.failed` ; jamais d'adresse, d'objet ni de contenu.

## 8. Sécurité

Voir ADR 008 §15. Contrôles propres à cette spec : (1) la signature du webhook est vérifiée **avant** toute lecture de base ; (2) `workspace_id` des effets du webhook = celui du message trouvé ; (3) jeton de désinscription : la charge signée donne `workspace_id` et `contact_id`, chaque requête filtre quand même les deux ; (4) aucune route n'accepte du HTML ou une URL non `http(s)` ; (5) `select` explicite : `rendered` n'est lu que par la consultation d'un message simulé (droit `read`, scopé au workspace) ; (6) `/api/cron/*` refuse sans secret et reste fermée si `CRON_SECRET` est absent ; (7) aucun secret en `NEXT_PUBLIC_*` ; (8) isolation testée (§11).

## 9. Plan de migration `0005_envoi_emails` (via `/migrate-db`, une transaction)

**Une migration est nécessaire. Ne la générer et ne l'appliquer qu'après validation de l'ADR 008 par l'utilisateur.** Le schéma Drizzle et les constantes sont déjà écrits (additif, `npx tsc --noEmit` vert) ; `drizzle-kit generate` produira les opérations, à relire contre la liste ci-dessous. **Jamais de `drizzle-kit push`.**

**Opérations SQL, dans l'ordre :**
1. `CREATE TABLE consent_attestations` (+ unique `(workspace_id, id)`, 5 CHECK, index) — avant `contacts`, qui la référence.
2. `ALTER TABLE contacts ADD COLUMN consent_status text DEFAULT 'unknown' NOT NULL` ; `consent_text_version integer` ; `consent_attestation_id uuid` ; `consent_withdrawn_at timestamptz` ; `consent_withdrawn_reason text` ; `unreachable_at timestamptz` (défaut constant : modification du catalogue seulement, PostgreSQL 11 et plus).
3. `ALTER TABLE contacts ADD CONSTRAINT` : `contacts_consent_status_ck`, `contacts_consent_withdrawn_reason_ck`, `contacts_consent_coherence_ck`, `contacts_consent_text_version_ck` (vrais pour toutes les lignes existantes : toutes `unknown`, aucun retrait), puis la clé étrangère composite `contacts_consent_attestation_fk` (`ON DELETE restrict`, colonnes nulles : non évaluée).
4. `CREATE INDEX contacts_workspace_consent_status_idx ON contacts (workspace_id, consent_status)`.
5. `CREATE TABLE email_settings`, `email_campaigns` (+ unique, CHECK, 2 index), `email_campaign_selection`, `email_messages` (+ 2 unique dont un partiel, 2 FK composites, ~11 CHECK, 4 index dont 2 partiels), `email_events`, `email_usage`.
6. `ALTER TABLE interactions DROP CONSTRAINT interactions_type_ck` puis `ADD CONSTRAINT interactions_type_ck CHECK (type IN (… liste actuelle + 7 types …))`.

**À vérifier dans le SQL généré :** aucun `DROP`/`ALTER` sur une autre table que `contacts` (colonnes, CHECK, index, FK de l'étape 2 à 4) et `interactions` (CHECK) ; **aucun paramètre lié vide dans les CHECK** (piège déjà rencontré en `0000`) ; la liste du CHECK `interactions_type_ck` conserve l'ordre existant puis les 7 nouveaux types en fin ; l'expression régulière des CHECK `email_settings` et `email_campaigns` (`\r`, `\n`) apparaît correctement échappée ; les index partiels portent leur `WHERE`.

**Risques** : faibles à moyens. Colonnes nullables ou à défaut constant : instantané (verrou `ACCESS EXCLUSIVE` bref) ; validation des quatre CHECK de `contacts` et création de l'index : un parcours de `contacts` (≈ 5 000 lignes) ; remplacement du CHECK de `interactions` : un parcours de la table (dizaines de milliers de lignes), verrou exclusif de quelques centaines de millisecondes ; sept tables neuves vides. **Aucune donnée existante n'est modifiée ni supprimée**, mais **toutes les lignes de `contacts` ont `consent_status = 'unknown'`** : conséquence voulue (aucun envoi avant attestation ou nouveau consentement). Ordre impératif : migration avant tout code qui lit ou écrit ces colonnes ; l'ancien code ignore les colonnes ajoutées.

**Retour arrière** (`drizzle/rollbacks/envoi_emails.sql`, à écrire par `backend` au moment de la migration, ordre inverse) :
1. `DROP TABLE email_usage, email_events, email_messages, email_campaign_selection, email_campaigns, email_settings` (ordre des dépendances ; **supprime tous les envois, files, événements et réglages d'Expéditeur** : annoncer l'impact).
2. `DROP INDEX contacts_workspace_consent_status_idx` ; `ALTER TABLE contacts DROP CONSTRAINT contacts_consent_attestation_fk, … les 4 CHECK …, DROP COLUMN` des six colonnes (**perd les états de consentement, désinscriptions et injoignables** : irrécupérables ; les Activités qui les décrivent subsistent, donc un rejeu peut reconstruire les retraits avec un script, mais pas les attestations sans leur table).
3. `DROP TABLE consent_attestations` (**perd les pièces d'attestation** : à n'exécuter qu'avec export préalable).
4. Rétablir l'ancien `interactions_type_ck` **uniquement si** `SELECT count(*) FROM interactions WHERE type IN (…7 nouveaux types…)` vaut 0 ; sinon **laisser le CHECK étendu** (inoffensif) plutôt que supprimer des Activités.
Puis retirer l'entrée `0005` de `drizzle/meta/_journal.json` et son snapshot, et de `drizzle.__drizzle_migrations`. Le retour arrière du **code** est distinct (l'ancien code ignore les colonnes et tables). **Retour avant tout envoi réel : sans perte** (tables vides, tous les contacts `unknown`). **Après des envois réels : perte irréversible de l'historique de consentement et des désinscriptions : ne jamais revenir en arrière sans export** (`pg_dump` des tables `email_*`, `consent_attestations` et des colonnes `consent_*`).

**Vérifications après migration** :
- `\d contacts` : 6 colonnes, 4 CHECK, la clé étrangère et l'index ; `SELECT count(*) FROM contacts WHERE consent_status <> 'unknown'` = 0 ; `count(*)` de `contacts` et `interactions` inchangés ; 7 tables neuves vides.
- En transaction annulée : statut `maybe` refusé ; `withdrawn` sans date refusé ; `granted` sans `consent_at` refusé ; message `excluded` sans motif refusé ; message `queued` avec motif refusé ; test avec contact refusé ; doublon `(workspace_id, dedupe_key)` refusé ; message dont la Campagne est d'un autre workspace refusé (FK composite) ; type d'Activité `email_unsubscribed` accepté, `foo` refusé ; deux événements au même `provider_event_id` : le second refusé.
- `npx tsc --noEmit`, `npm run test`, `npm run test:e2e`.

## 10. Modifications du code existant (conception, rien n'est écrit hors `src/db/`)

| Fichier | Modification |
|---|---|
| `src/server/services/contacts.ts` (`enrichContactInTx`, `upsertContactInTx`) | `consentAt` / `consentSource` passent par `recordConsentInTx` ; l'upsert ne pose jamais `granted` seul ; changement d'e-mail remet `unreachable_at` à `NULL` |
| `src/server/services/public-quiz.ts` | consentement via `recordConsentInTx` avec porte du texte (§3) ; `metadata.consent` de `quiz_completed` inchangé |
| `src/server/schemas/contact-filters.ts`, `contact-filters.ts` | facette `marketing` (§3) |
| `src/server/services/permissions.ts` (+ test) | action `send` |
| `src/lib/auth-redirect.ts` (+ test) | exceptions du proxy (§6) |
| `src/server/services/rate-limit.ts` | nouvelles limites et clés (§6) |
| `src/lib/labels.ts` | libellés français : états de consentement, statuts de Campagne et de message, motifs d'exclusion, types d'Activité ajoutés |
| `src/server/services/contact-activities.ts` | rendu des nouveaux types d'Activité sur la fiche |
| `vitest` (fichier d'initialisation) | `fetch` sortant qui lève ; variables d'environnement de test (transport simulé, secrets factices) |
| `.env.example` | variables de l'ADR 008 §16 (tâche `devops`) |
| `docs/design/`, `src/app/apercu/emails/` | l'aperçu reste une maquette ; les écrans réels le remplacent épic par épic |

**Points à arbitrer par l'utilisateur** (ADR 008, fin) :
1. **Désinscription en deux temps** depuis le pied de page (un bouton), le un clic de la messagerie restant immédiat (recommandé).
2. **Porte du texte de consentement du quiz** (`quiz_consent_reviewed_at`) (recommandé).
3. **Paquets** `@react-email/components` et `resend` (sans `svix`), et **plan Vercel** (cron `*/5` sur Pro, ou Hobby avec `after()` plus GitHub Action) (recommandé : confirmer le plan).

À confirmer par `devops` avant le déploiement : plan Resend (limites mensuelles, requêtes par seconde), valeurs de `EMAIL_*_LIMIT_MAX`, suivi des ouvertures désactivé au niveau du domaine Resend, sous-domaine vérifié (SPF, DKIM, DMARC), URL du webhook déclarée.

## 11. Tests exigés (agent `qa`, tous sans réseau)

- **Éligibilité** : chaque état (valide, inconnu, désinscrit, injoignable, désinscrit et injoignable, adresse invalide) ; parité de `resolveMarketingState` et de `marketingStateSql` ; filtre « Consentement » ; un Segment contenant des exclus ne les envoie pas.
- **Consentement** : transitions de l'ADR 008 §3 (dont `withdrawn` → `granted` seulement par date postérieure, case décochée sans effet, import sans effet, plainte interdit « Se réabonner ») ; porte du texte de quiz (`gated`) ; API avec et sans source ; attestation (rôles, `withdrawn` exclus, `granted` inchangés, une Activité par contact, décompte attendu) ; changement d'adresse.
- **Désinscription** : jeton valide, falsifié, tronqué, d'un autre workspace, contact supprimé (réponse identique) ; idempotence (une Activité) ; messages en attente annulés ; un clic `POST` ; réabonnement ; jeton de test ; limitation de débit.
- **Webhook** : signature absente, invalide, horodatage ancien, secret absent (503), rejeu (un seul effet), message inconnu (200 sans effet), rebond permanent / temporaire, plainte, livraison, `opened` ignoré par défaut, corps non JSON ; vecteurs de signature fixes ; aucune lecture de base avant la signature.
- **Envoi** : 250 destinataires en 3 lots, chacun servi **une fois** après relance et après interruption entre la réclamation et le résultat ; reprise d'un lot `sending` avec la même clé ; réessai (2 min, 10 min) puis `failed` ; erreur définitive sans arrêt des autres ; lot rejeté puis envois unitaires ; plafond jour et mois, étalement et reprise le lendemain (horloge injectée) ; deux exécutions simultanées ne dépassent pas le plafond ni ne servent deux fois ; un contact désinscrit pendant l'envoi n'est pas servi ; décompte de confirmation = messages créés ; annulation ; renvoi des échecs ; second lancement refusé ; contenu modifié après lancement refusé.
- **Transports** : simulé sans réseau et message conservé ; liste d'autorisation (autorisé réel via faux client, autre simulé, `production` refuse) ; repli simulé sans clé ; correspondance des champs et en-têtes envoyés à Resend.
- **Rendu** : liens non `http(s)` refusés et ignorés au rendu ; texte avec `<script>` échappé ; variable prénom et valeur de remplacement ; aucun `{{` ni variable brute dans la sortie ; pied de page présent partout (dont test) ; en-têtes `List-Unsubscribe` et `List-Unsubscribe-Post`.
- **Isolation** : un membre de A ne lit ni ne modifie Campagnes, messages, réglages, attestations, consentements de B ; ciblage `selection` avec un contact de B refusé (aussi par la base) ; lancement d'une Campagne de B : `NOT_FOUND` ; jeton de A inopérant sur B.
- **Rôles** : éditeur et lecture seule refusés au lancement, à l'annulation, au renvoi, à l'attestation et aux réglages ; lecture seule refusée au test.
- **Journaux** : aucune adresse, aucun objet ni jeton dans les lignes émises pendant un envoi et un webhook.
- **Playwright** : rédiger, tester, envoyer en simulé à un Segment puis à une sélection de 1, retrouver l'Activité sur la fiche, ouvrir le message simulé, se désinscrire depuis son lien ; proxy : `/desinscription/…` accessible sans session.
- **Recette de préproduction (manuelle)** : envoi réel vers les adresses de test de Resend (livré, rebond, plainte) ; chaque événement appliqué une seule fois.
