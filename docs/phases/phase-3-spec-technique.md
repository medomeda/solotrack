# Phase 3 — Email Marketing Automation — Spécification technique (lot 1 : épics 3.6, 3.5, 3.2)

**Statut :** proposée le 2026-12-01 par l'agent `architect`, **ADR 008 proposée** (les 3 points de sa fin restent à valider avant la migration). **Une migration `0005_envoi_emails`, non générée.**
**Documents liés :** `docs/phases/phase-3-prd.md` (règles et critères, qui font foi), `docs/adr/008-envoi-emails.md` (décisions et alternatives), `docs/TASKS.md` (backlog Phase 3), `docs/phases/phase-2-spec-technique.md` (modèle de structure), `docs/phases/phase-1-spec-technique.md` (conventions).
**Schéma Drizzle :** `src/db/schema/consent-attestations.ts`, `email-settings.ts`, `email-campaigns.ts`, `email-messages.ts`, colonnes ajoutées à `contacts.ts` ; constantes dans `src/db/constants.ts`.
**Hors lot 1 mais prévu par le modèle :** statistiques (3.4 : colonnes `first_clicked_at`, `first_opened_at`, table `email_events`), Modèles (3.3 : table et colonne additives, **spécifiés au §12**, lot 2), Séquences (3.1 : tables additives, `campaign_id` de `email_messages` relâché), « Programmer » (`scheduled_at`, statut `scheduled`).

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

---

## 12. Lot 2 — Épic 3.3 Modèles réutilisables

**Statut :** proposée le 2026-12-02 par l'agent `architect`, **validée le 2026-12-03** (les 5 points du §12.7 acceptés) ; décisions dans l'**ADR 008, amendement du 2026-12-02 (épic 3.3), §18**. Schéma Drizzle écrit et migration `0006_modeles_emails` appliquée sur `blm_dev` et `blm_test` le 2026-12-03. Critère visé : PRD de phase §5.2 (dernier point) et §5.5 (dernier critère).

### 12.1 Schéma de données

**Nouvelle table `email_templates`** (fichier `src/db/schema/email-templates.ts`, exporté par `index.ts`) :

| Colonne | Type | Contrainte |
|---|---|---|
| `id` | `uuid` | PK, `defaultRandom()` |
| `workspace_id` | `uuid NOT NULL` | FK `organization.id` `ON DELETE cascade` |
| `name` | `text NOT NULL` | CHECK `email_templates_name_ck` : `char_length(btrim(name)) BETWEEN 1 AND 120 AND char_length(name) <= 120` |
| `subject` | `text NOT NULL DEFAULT ''` | CHECK `email_templates_subject_ck` : `≤ 200` et `!~ '[\r\n]'` (copie de `email_campaigns_subject_ck`) |
| `preview_text` | `text NULL` | CHECK `email_templates_preview_ck` : nul ou `≤ 150` |
| `content` | `jsonb NOT NULL` | CHECK `email_templates_content_object_ck` : `jsonb_typeof(content) = 'object'` (le schéma Zod est la vraie validation) |
| `created_by` | `uuid NULL` | FK `user.id` `ON DELETE set null` |
| `created_at`, `updated_at` | `timestamptz NOT NULL DEFAULT now()` | `updated_at` avec `$onUpdate` |

Contraintes et index : `unique email_templates_workspace_id_uq (workspace_id, id)` (cible de la clé composite) ; `uniqueIndex email_templates_workspace_name_lower_uq (workspace_id, lower(name))` (nom unique sans casse, comme `segments`). Pas d'autre index : ≤ 100 lignes par workspace, l'index unique en tête `workspace_id` sert la liste.

**Colonne ajoutée à `email_campaigns`** : `template_id uuid NULL` ; clé étrangère composite `email_campaigns_template_fk (workspace_id, template_id) → email_templates (workspace_id, id)` **`ON DELETE no action`** (défaut Drizzle ; `MATCH SIMPLE`, non évaluée si `template_id` est nul) ; index partiel `email_campaigns_workspace_template_idx (workspace_id, template_id) WHERE template_id IS NOT NULL` (comptage et détachement).

**Constantes** (`src/db/constants.ts`) : `EMAIL_TEMPLATE_NAME_MAX_LENGTH = 120`, `EMAIL_TEMPLATES_MAX = 100`.

Aucune nouvelle Activité, aucun changement de `interactions_type_ck`, aucune modification de données existantes.

### 12.2 Schémas Zod (`src/server/schemas/email-templates.ts`)

Réutilise `campaignNameSchema` (ou son équivalent `templateNameSchema` aux mêmes règles), `emailSubjectSchema`, `emailPreviewTextSchema`, `emailContentSchema` : **aucune règle de contenu propre aux Modèles**.

```ts
templateIdSchema            = z.object({ templateId: z.uuid() });
saveCampaignAsTemplateSchema = z.object({ campaignId: z.uuid(), name: templateNameSchema });
renameTemplateSchema        = z.object({ templateId: z.uuid(), name: templateNameSchema });
// createCampaignFromTemplate : templateIdSchema ; deleteTemplate : templateIdSchema ; listTemplates : aucune entrée
```

### 12.3 Service (`src/server/services/email-templates.ts`) et Server Actions (`src/server/actions/email-templates.ts`)

Actions via `runAction` (contexte → Zod → droit → logique → `revalidatePath`), `PATHS = ["/emails/modeles", "/emails/campagnes"]`, retour `Result` de `src/lib/result.ts`.

| Action (service) | Entrée | Droit | Retour | Comportement |
|---|---|---|---|---|
| `listTemplatesAction` (`listTemplates`) | — | `read` | `Result<TemplateSummary[]>` : `{ id, name, subject, blockTypes: string[], usageCount, updatedAt }` | Select explicite filtré `workspace_id` ; `usageCount` par sous-requête `count(*)` sur `email_campaigns` **du même workspace** groupée par `template_id` ; `blockTypes` (types des blocs, pour la silhouette) extraits côté serveur, jamais de HTML ; tri `updated_at desc` |
| `saveCampaignAsTemplateAction` (`saveCampaignAsTemplate`) | `{ campaignId, name }` | `write` | `Result<{ id }>` | Transaction : Campagne relue **dans le workspace** (sinon `NOT_FOUND`), tout statut accepté ; `parseStoredEmailContent` (illisible → `VALIDATION`) ; aucun bloc → `VALIDATION` « Ajoutez au moins un bloc avant d'enregistrer un Modèle » ; `count(*)` des Modèles ≥ 100 → `VALIDATION` « 100 Modèles au maximum : supprimez-en un » ; insertion (copie de `subject`, `preview_text`, `content`) ; violation `23505` sur l'index du nom → `NAME_TAKEN` |
| `createCampaignFromTemplateAction` (`createCampaignFromTemplate`) | `{ templateId }` | `write` | `Result<{ id }>` (l'interface ouvre `/emails/campagnes/[id]`) | Modèle relu dans le workspace (`NOT_FOUND`) ; contenu illisible → `VALIDATION` ; insertion d'un brouillon : `name` = nom du Modèle, `subject`, `preview_text`, `content` copiés, `template_id` = Modèle, ciblage vide, `created_by` |
| `renameTemplateAction` (`renameTemplate`) | `{ templateId, name }` | `write` | `Result<{ id }>` | `UPDATE … WHERE workspace_id AND id RETURNING` (aucune ligne → `NOT_FOUND`) ; `23505` → `NAME_TAKEN` |
| `deleteTemplateAction` (`deleteTemplate`) | `{ templateId }` | `delete` (admin) | `Result<{ id, detachedCount }>` | Transaction : `UPDATE email_campaigns SET template_id = NULL, updated_at = updated_at WHERE workspace_id = :ws AND template_id = :id` (l'`updated_at` des Campagnes est conservé : expression `sql\`${emailCampaigns.updatedAt}\`` pour neutraliser `$onUpdate`), puis suppression du Modèle `WHERE workspace_id AND id RETURNING` (aucune ligne → `NOT_FOUND`, transaction annulée) ; journal `email.template.deleted` |

À **ne pas** modifier : `createCampaign`, `updateCampaign`, `duplicateCampaign` (ce dernier ne copie pas `template_id`, comportement voulu, à couvrir par un test). `getCampaign` peut exposer le nom du Modèle d'origine (« Créée depuis le Modèle X ») : coupable.

### 12.4 Écrans

- **Emails > Modèles** (`src/app/(dashboard)/emails/modeles/page.tsx`, remplace le lien vers `/apercu/emails/modeles` de `emails/page.tsx` et l'onglet correspondant) : grille de la maquette **sans catégorie**. Par Modèle : silhouette calculée depuis `blockTypes` (composant pur, sans rendu HTML), nom, objet en clair s'il existe, « Utilisé dans N campagnes » (« Pas encore utilisé » à 0), date de mise à jour. Actions : **Utiliser** (éditeur, admin) → nouveau brouillon ouvert dans l'éditeur ; **Renommer** (dialogue) ; **Supprimer** (admin, `DeleteConfirmationDialog` : « Utilisé dans N campagnes : elles ne seront pas modifiées »). **Pas de bouton « Nouveau modèle »** ; état vide : « Aucun Modèle pour l'instant. Ouvrez une Campagne et choisissez « Enregistrer comme Modèle ». » États chargement et erreur existants (`emails/loading.tsx`, `error.tsx`). Lecture seule : liste sans actions.
- **« Enregistrer comme Modèle »** : dans le menu d'actions d'une Campagne (liste `campaign-row-actions.tsx` et en-tête de l'éditeur ou de la page de suivi), **quel que soit son statut** (une newsletter envoyée est la source naturelle) ; dialogue avec le nom prérempli par le nom de la Campagne ; brouillon modifié non enregistré : enregistrer d'abord (le service lit la version en base). Succès : toast avec lien « Voir les Modèles ».
- **« Utiliser un Modèle » à la création** : `NewCampaignButton` ouvre, **s'il existe au moins un Modèle**, un dialogue « Partir d'une page vierge » ou choix d'un Modèle (liste nom + nombre d'utilisations) ; sans Modèle, comportement actuel inchangé (brouillon vide direct).
- **Édition du contenu d'un Modèle : non au lot 2** (recommandation, voir ADR §18) : renommer et supprimer seulement.
- **Aperçu d'un Modèle** (rendu complet dans un dialogue via le rendu existant `renderCampaignPreview`) : coupable, hors critère.

### 12.5 Tests attendus (agent `qa`)

**Vitest d'intégration** (`src/server/services/email-templates.test.ts`, base `blm_test`, deux workspaces) :
- Enregistrer : copie exacte de l'objet, du texte d'aperçu et du contenu ; Campagne envoyée acceptée ; contenu vide refusé ; nom en double sans tenir compte de la casse → `NAME_TAKEN` ; 101e Modèle refusé.
- Utiliser : brouillon créé avec le contenu du Modèle, `template_id` posé, ciblage vide ; modifier ensuite la Campagne ne change pas le Modèle ; renommer ou supprimer le Modèle ne change ni le contenu ni l'`updated_at` de la Campagne ; suppression → `template_id` nul, Campagne intacte.
- Comptage : N Campagnes créées depuis le Modèle → `usageCount = N` ; une Campagne supprimée sort du compte ; une Campagne **dupliquée** n'est pas comptée (`template_id` non copié).
- **Isolation** : la liste de A ne contient aucun Modèle de B ; enregistrer depuis une Campagne de B, utiliser, renommer ou supprimer un Modèle de B → `NOT_FOUND` sans effet ; le compteur de A ignore les Campagnes de B ; **la base refuse** une Campagne de A dont `template_id` est un Modèle de B (insertion directe, erreur de clé étrangère `23503`).
- **Rôles** : lecture seule refusée sur enregistrer, utiliser, renommer, supprimer (`FORBIDDEN`) mais autorisée à lister ; éditeur refusé sur supprimer.
- **Aucune Activité** : `count(*)` de `interactions` inchangé après chaque opération.
- Zod : `templateId` non UUID, nom vide ou trop long → `VALIDATION`.

**Playwright** (`e2e/email-templates.spec.ts`) : connecté admin, ouvrir une Campagne existante → « Enregistrer comme Modèle » → le Modèle apparaît dans Emails > Modèles avec « Pas encore utilisé » → « Utiliser » → l'éditeur s'ouvre sur un brouillon avec le même objet et les mêmes blocs → retour à Modèles : « Utilisé dans 1 campagne » ; puis « Nouvelle campagne » propose le Modèle ; supprimer le Modèle (confirmation) laisse la Campagne intacte. Vérifier le rendu réel (capture), pas seulement le code.

### 12.6 Plan de migration `0006_modeles_emails` (via `/migrate-db`, une transaction)

**Ne générer et n'appliquer qu'après validation de l'amendement par l'utilisateur.** Étapes : écrire `src/db/schema/email-templates.ts`, la colonne et la clé de `email_campaigns.ts`, les constantes ; `npx tsc --noEmit` ; `npm run db:generate` ; relire le SQL ; appliquer sur `blm_dev` puis `blm_test`. **Jamais de `drizzle-kit push`.**

**Opérations SQL attendues, dans l'ordre** :
1. `CREATE TABLE email_templates` (colonnes §12.1, 4 CHECK, unique `(workspace_id, id)`), FK `organization` (cascade) et `user` (set null).
2. `CREATE UNIQUE INDEX email_templates_workspace_name_lower_uq ON email_templates (workspace_id, lower(name))`.
3. `ALTER TABLE email_campaigns ADD COLUMN template_id uuid` (nullable, sans défaut : catalogue seulement).
4. `ALTER TABLE email_campaigns ADD CONSTRAINT email_campaigns_template_fk FOREIGN KEY (workspace_id, template_id) REFERENCES email_templates (workspace_id, id) ON DELETE no action` (toutes les lignes ont `template_id` nul : validation instantanée).
5. `CREATE INDEX email_campaigns_workspace_template_idx ON email_campaigns (workspace_id, template_id) WHERE template_id IS NOT NULL`.

**À vérifier dans le SQL généré** : aucun `DROP` ni `ALTER` sur une autre table que `email_campaigns` (colonne, FK, index) ; aucun paramètre lié vide dans les CHECK ; l'expression `[\r\n]` correctement échappée ; l'index partiel porte son `WHERE` ; l'index unique porte `lower(name)`.

**Risque : 🟢 faible.** Une table neuve vide ; une colonne nullable sans défaut (verrou `ACCESS EXCLUSIVE` bref sur `email_campaigns`, quelques lignes) ; une FK validée sur des valeurs toutes nulles ; un index sur une table de quelques lignes. Aucune donnée modifiée ni supprimée. L'ancien code ignore la colonne et la table (ordre libre, mais migration avant le code qui les lit).

**Retour arrière** (`drizzle/rollbacks/modeles_emails.sql`, à écrire au moment de la migration, ordre inverse) :
1. `DROP INDEX IF EXISTS email_campaigns_workspace_template_idx;`
2. `ALTER TABLE email_campaigns DROP CONSTRAINT IF EXISTS email_campaigns_template_fk;`
3. `ALTER TABLE email_campaigns DROP COLUMN IF EXISTS template_id;` (perd seulement le lien « créée depuis » : le contenu des Campagnes est intact)
4. `DROP TABLE IF EXISTS email_templates;` (**perd les Modèles enregistrés** : exporter avant si des Modèles existent, `pg_dump -t email_templates`)
Puis retirer l'entrée `0006` de `drizzle/meta/_journal.json`, son snapshot, et sa ligne de `drizzle.__drizzle_migrations`. Retour arrière sans perte tant qu'aucun Modèle n'a été créé.

**Vérifications après migration** : `\d email_templates` et `\d email_campaigns` (colonne, FK, index) ; `count(*)` de `email_campaigns` inchangé, `template_id` nul partout ; en transaction annulée : Modèle au nom vide refusé, objet avec retour à la ligne refusé, deux noms ne différant que par la casse dans un workspace refusés (acceptés dans deux workspaces), Campagne de A pointant un Modèle de B refusée (FK), suppression d'un Modèle encore référencé refusée (`NO ACTION`), **suppression d'un workspace possédant un Modèle utilisé par une Campagne acceptée** (les deux cascades dans la même instruction) ; `npx tsc --noEmit`, `npm run test`, `npm run test:e2e`.

### 12.7 Points à valider par l'utilisateur (recommandation entre parenthèses)

1. **Contenu d'un Modèle** : objet, texte d'aperçu et blocs, sans description ni catégorie (oui).
2. **Nom unique par workspace**, sans tenir compte de la casse (oui).
3. **Rôles** : l'éditeur enregistre, utilise et renomme ; seul l'admin supprime (oui, comme les Campagnes).
4. **Pas d'édition du contenu d'un Modèle au lot 2** : renommer, supprimer, et « utiliser puis réenregistrer » pour le changer (oui ; l'éditeur de Modèle est additif plus tard).
5. **Compteur** = Campagnes existantes créées depuis le Modèle, la duplication d'une Campagne n'en étant pas une utilisation (oui).

---

## 12 bis. Épic 3.3 — Modèles de départ (fournis par la plateforme)

**Statut :** décidée par l'utilisateur le 2026-12-03, conçue par l'agent `architect` le même jour ; décisions dans l'**ADR 008, amendement du 2026-12-03, §19**. **Aucune migration, aucune écriture en base pour les définir.** Complète le §12 sans le modifier, sauf deux points signalés ci-dessous (dialogue « Nouvelle campagne » toujours ouvert, liste des problèmes enrichie).

### 12 bis.1 Fichiers

| Fichier | Contenu |
|---|---|
| `src/server/email/starter-templates.ts` (nouveau) | `STARTER_TEMPLATE_KEYS` (tuple `as const` des 7 clés), `type StarterKey`, `type StarterTemplate = { key: StarterKey; name: string; description: string; subject: string; previewText: string; content: EmailContent }`, constantes en français, `getStarterTemplates(locale: "fr" = "fr"): readonly StarterTemplate[]`, `getStarterTemplate(key)`, `listStarterTemplateSummaries(): StarterTemplateSummary[]` (`{ key, name, description, subject, blockTypes }`, jamais de HTML). Objets gelés (`Object.freeze` profond ou `as const`). Identifiants de blocs stables et lisibles (`nl-1`, `nl-2`…), uniques dans chaque Modèle. `firstNameFallback: ""` partout. |
| `src/lib/email-placeholders.ts` (nouveau, pur, importable côté client et serveur) | `findPlaceholders(text): string[]`, `isPlaceholderUrl(url): boolean`, `placeholderIssues({ subject, previewText, content }): PlaceholderIssue[]` avec `PlaceholderIssue = { zone: "subject" \| "previewText" \| "content" \| "links"; message: string }` |
| `src/server/schemas/email-templates.ts` | `starterKeySchema = z.object({ starterKey: z.enum(STARTER_TEMPLATE_KEYS) })` |
| `src/server/services/email-templates.ts` | `createCampaignFromStarter(ctx, starterKey)` |
| `src/server/actions/email-templates.ts` | `createCampaignFromStarterAction(input)` |
| `src/server/services/email-campaigns.ts` | `launchIssues` : `campaign` devient `Pick<CampaignRow, "name" \| "subject" \| "previewText" \| "content">` (vérifier que `loadCampaignRow` sélectionne `previewText`) ; ajoute les messages de `placeholderIssues` |
| `src/lib/email-ui.ts` | `DraftState` gagne `previewText` ; `draftIssues` ajoute les mêmes messages (champ « Corriger » : `subject`, `previewText` ou `blocks` selon la zone) |

### 12 bis.2 Service et Server Action

| Action (service) | Entrée | Droit | Retour | Comportement |
|---|---|---|---|---|
| `createCampaignFromStarterAction` (`createCampaignFromStarter`) | `{ starterKey }` (`starterKeySchema` ; clé inconnue → `VALIDATION`) | `write` | `Result<{ id }>` (l'interface ouvre `/emails/campagnes/[id]`) | Via `runAction` (contexte → Zod → droit → logique → `revalidatePath(PATHS)`). Lit la constante, la **revalide** par `emailContentSchema.parse` (copie profonde, la constante n'est jamais partagée ni mutée) ; insère un brouillon `{ workspaceId: ctx.workspaceId, name, subject, previewText, content, templateId: null, createdBy: ctx.userId }`, ciblage vide ; journal `email.starter.used` (`workspaceId`, `userId`, `starterKey`, `campaignId`, jamais le contenu) ; aucune Activité. Erreur inattendue → `INTERNAL` journalisé `email.starter.use_failed`. |

Pas d'action de liste : les pages (composants serveur) appellent `listStarterTemplateSummaries()` directement (données publiques de la plateforme, pas de donnée de workspace) **après** `getWorkspaceContext()` comme le reste de la page. `listTemplates`, `createCampaignFromTemplate`, `renameTemplate`, `deleteTemplate` : inchangés.

### 12 bis.3 Garde-fou « emplacement à remplacer » (ADR 008 §19)

- **Motif** : `/\[([^\[\]\r\n]{1,200})\]/gu`, retenu seulement si le contenu entre crochets contient une lettre (`/\p{L}/u`). Résultat dédoublonné, dans l'ordre du document, crochets compris (`[Date de l'atelier]`).
- **Zones analysées** : objet ; texte d'aperçu ; `firstNameFallback` ; texte des blocs `heading` ; chaque paragraphe et chaque élément de liste des blocs `text`, empans `{ text }` **concaténés** (les empans `{ variable }` comptent pour une chaîne vide) ; libellé des blocs `button`. Non analysés : nom de la Campagne, nom d'un Modèle.
- **Liens** : `isPlaceholderUrl(url)` vrai si `new URL(url).hostname` se termine par `.invalid` (comparaison en minuscules ; URL illisible → faux, déjà refusée ailleurs). Analysés : `url` des boutons et `href` des empans.
- **Messages** (identiques client et serveur ; au plus 3 emplacements cités puis « … ») :
  - `L'objet contient un emplacement à remplacer : [mois].` / `L'objet contient 2 emplacements à remplacer : [mois], [sujet].`
  - `Le texte d'aperçu contient un emplacement à remplacer : […].` (même forme)
  - `Le contenu contient 5 emplacements à remplacer : [Date de l'atelier], [heure de début], [heure de fin]…`
  - `Le bouton « Je m'inscris » pointe vers un lien à remplacer.` (un message par bouton, au plus 3, puis `Et 2 autres liens à remplacer.`) ; pour un lien dans le texte : `Un lien du texte est à remplacer (« <texte du lien, 40 caractères> »).`
- **Effets** : bloquant pour `launchCampaign` (dans `launchIssues`, donc `VALIDATION` / `launch_blocked` / `details.issues`, aucun message créé) ; affiché par `draftIssues` dans l'étape Envoi (bouton « Envoyer » désactivé, liens « Corriger ») ; **non bloquant** pour l'e-mail de test et l'aperçu ; sans effet sur l'enregistrement automatique, « Enregistrer comme Modèle », « Dupliquer ».
- **Éditeur** : sous le champ « Adresse du lien » d'un bouton dont l'URL est un lien à remplacer, aide visible « Remplacez ce lien par votre propre adresse » (`aria-invalid`), sans autre changement de l'éditeur.

### 12 bis.4 Écrans

- **Emails > Modèles** : nouvelle section **« Modèles de départ »** **au-dessus** de « Vos Modèles » (titre de section `h2` ajouté pour les Modèles du workspace). Grille identique à celle des Modèles (silhouette `TemplateSketch` depuis `blockTypes`, nom, description d'une ligne, objet en clair) ; pas de compteur, pas de date, pas de renommer ni supprimer ; bouton **« Utiliser »** (`write`) qui appelle `createCampaignFromStarterAction` puis ouvre l'éditeur ; lecture seule : cartes sans bouton. Phrase d'introduction : « Des points de départ rédigés pour vous. Remplacez les passages entre crochets avant d'envoyer. » L'état vide de « Vos Modèles » reste celui du §12.4 (la page n'est donc plus jamais vide).
- **Dialogue « Nouvelle campagne »** (`new-campaign-button.tsx`) : **change** par rapport au §12.4 : comme il existe toujours au moins un Modèle de départ, le dialogue **s'ouvre toujours**. Ordre : « Partir d'une page vierge », puis « Vos Modèles » (s'il y en a), puis « Modèles de départ » (nom + description). Le composant reçoit `starters: StarterChoice[]` (`key`, `name`, `description`) en plus de `templates` ; `pendingChoice` accepte la clé `starter:…` (les clés et les UUID ne peuvent pas se confondre).
- **Éditeur** : rien de nouveau hors liste des problèmes et aide du lien (§12 bis.3).

### 12 bis.5 Contenu des 7 Modèles de départ

**Notation** (pour la rédaction seulement ; dans le code, tout est en blocs typés, **jamais de Markdown**) : `LOGO` = bloc `logo` ; `TITRE` = `heading` ; `§` = paragraphe d'un bloc `text` (les paragraphes consécutifs d'un même passage peuvent être regroupés dans un seul bloc `text`) ; `•` = élément d'une liste à puces (`bullets`) ; `{prénom}` = empan `{ variable: "firstName" }` ; `**…**` = empan `bold: true` ; `_…_` = empan `italic: true` ; `BOUTON` = `button` (libellé → URL) ; `———` = `divider`. Vouvoiement ; `firstNameFallback: ""` (« Bonjour {prénom}, » devient « Bonjour, »). Chaque Modèle contient au moins l'emplacement `[Votre prénom]` : aucun ne peut partir tel quel. Les objets n'utilisent `{{prenom}}` qu'à une place où une valeur vide se lit bien, et évitent `:`, `?` et `!` (voir remarque §12 bis.7).

#### 1. Newsletter mensuelle — `starter:newsletter-mensuelle`
- **Description** : Les nouvelles du mois : un conseil, une actualité, un rendez-vous.
- **Objet** : `Les nouvelles de [mois], et un conseil pour vous`
- **Aperçu** : `Un conseil à appliquer cette semaine, et ce qui arrive ce mois-ci.`
- **Blocs** :
  - `LOGO`
  - `TITRE` Les nouvelles de [mois]
  - `§` Bonjour {prénom},
  - `§` Voici ce que je souhaitais partager avec vous ce mois-ci : un conseil à mettre en pratique, une actualité et un rendez-vous à noter.
  - `———`
  - `TITRE` Le conseil du mois
  - `§` [Votre conseil en deux ou trois phrases : une idée simple, un exemple concret, une action à faire cette semaine.]
  - `TITRE` Ce qui se passe en ce moment
  - `•` [Actualité 1 : un nouveau programme, une date, une ressource]
  - `•` [Actualité 2]
  - `TITRE` À noter dans votre agenda
  - `§` [Date et nature du prochain rendez-vous : atelier, direct, séance de questions-réponses.]
  - `BOUTON` En savoir plus → `https://lien-a-remplacer.invalid/en-savoir-plus`
  - `———`
  - `§` Merci de me lire. Si une question vous trotte dans la tête, répondez simplement à cet e-mail : je lis chaque réponse.
  - `§` À très bientôt,
  - `§` [Votre prénom]

#### 2. Bienvenue après le quiz — `starter:bienvenue-quiz`
- **Description** : Pour les contacts d'un même résultat de quiz : merci, résultat, appel découverte.
- **Objet** : `Bonjour {{prenom}}, votre résultat et la prochaine étape`
- **Aperçu** : `Merci d'avoir répondu au quiz. Voici ce que votre résultat dit de vous.`
- **Blocs** :
  - `LOGO`
  - `TITRE` Merci d'avoir répondu au quiz
  - `§` Bonjour {prénom},
  - `§` Merci d'avoir pris quelques minutes pour répondre à « [Nom du quiz] ». C'est un premier pas, et il compte.
  - `TITRE` Votre résultat : [Nom du résultat]
  - `§` [En deux ou trois phrases, ce que ce résultat révèle : la force sur laquelle vous appuyer, le point qui vous freine aujourd'hui.]
  - `TITRE` La prochaine étape
  - `§` Le plus utile maintenant : en parler ensemble pendant 30 minutes. Lors de cet appel découverte, nous faisons le point sur votre situation et je vous indique la piste la plus adaptée. C'est **gratuit et sans engagement**.
  - `BOUTON` Réserver mon appel découverte → `https://lien-a-remplacer.invalid/prise-de-rendez-vous`
  - `§` Vous préférez d'abord poser une question ? Répondez à cet e-mail, je vous réponds personnellement.
  - `§` À très vite,
  - `§` [Votre prénom]

#### 3. Invitation à un atelier — `starter:invitation-atelier`
- **Description** : Inviter à un atelier ou un webinaire : date, programme, inscription.
- **Objet** : `Atelier le [date] – [Titre de l'atelier]`
- **Aperçu** : `Une heure pour avancer concrètement, avec du temps pour vos questions.`
- **Blocs** :
  - `LOGO`
  - `TITRE` [Titre de l'atelier]
  - `§` Bonjour {prénom},
  - `§` J'organise un atelier et j'aimerais beaucoup vous y retrouver.
  - `•` **Quand :** [Date de l'atelier], de [heure de début] à [heure de fin]
  - `•` **Où :** [En ligne, ou adresse du lieu]
  - `•` **Pour qui :** [Public visé]
  - `•` **Tarif :** [Gratuit, ou prix]
  - `TITRE` Ce que vous allez en retirer
  - `•` [Bénéfice 1]
  - `•` [Bénéfice 2]
  - `•` [Bénéfice 3]
  - `BOUTON` Je m'inscris → `https://lien-a-remplacer.invalid/inscription-atelier`
  - `§` Les places sont limitées à [nombre] participants, pour garder du temps pour vos questions.
  - `§` Au plaisir de vous y voir,
  - `§` [Votre prénom]

#### 4. Relance appel découverte — `starter:relance-appel-decouverte`
- **Description** : Reprendre contact avec un prospect et lui proposer un appel découverte.
- **Objet** : `Bonjour {{prenom}}, et si on prenait 30 minutes pour en parler`
- **Aperçu** : `Un échange gratuit et sans engagement pour faire le point.`
- **Blocs** (ton de message personnel, sans titre) :
  - `LOGO`
  - `§` Bonjour {prénom},
  - `§` Il y a quelque temps, vous vous êtes intéressé(e) à [sujet : le quiz, l'atelier, le programme]. Je voulais prendre de vos nouvelles.
  - `§` Si la question est toujours d'actualité pour vous, je vous propose un appel découverte de 30 minutes. L'idée est simple :
  - `•` faire le point sur votre situation actuelle ;
  - `•` clarifier ce que vous voulez vraiment ;
  - `•` repartir avec une première piste concrète, que nous travaillions ensemble ou non.
  - `BOUTON` Choisir un créneau → `https://lien-a-remplacer.invalid/prise-de-rendez-vous`
  - `§` C'est gratuit et sans engagement. Et si ce n'est pas le bon moment, répondez simplement « plus tard » : je comprendrai très bien.
  - `§` Belle journée,
  - `§` [Votre prénom]

#### 5. Annonce d'une offre — `starter:annonce-offre`
- **Description** : Annoncer l'ouverture d'un programme ou d'une offre d'accompagnement.
- **Objet** : `[Nom du programme] ouvre ses portes`
- **Aperçu** : `Les inscriptions sont ouvertes. Tout ce qu'il faut savoir en deux minutes.`
- **Blocs** :
  - `LOGO`
  - `TITRE` [Nom du programme] : les inscriptions sont ouvertes
  - `§` Bonjour {prénom},
  - `§` Depuis plusieurs mois, beaucoup d'entre vous me parlent de [difficulté fréquente]. J'ai conçu [Nom du programme] pour y répondre.
  - `TITRE` Pour qui
  - `§` Pour vous si [situation de la personne] et que vous voulez [résultat visé].
  - `TITRE` Ce que comprend le programme
  - `•` [Élément 1 : nombre de séances, durée]
  - `•` [Élément 2 : supports, exercices]
  - `•` [Élément 3 : suivi entre les séances]
  - `TITRE` Les informations pratiques
  - `•` **Démarrage :** [date]
  - `•` **Durée :** [durée]
  - `•` **Tarif :** [prix et facilités de paiement]
  - `•` **Places :** [nombre]
  - `BOUTON` Découvrir le programme → `https://lien-a-remplacer.invalid/programme`
  - `§` Une question avant de vous décider ? Répondez à cet e-mail ou réservez un appel découverte : nous verrons ensemble si c'est le bon moment pour vous.
  - `§` Bien à vous,
  - `§` [Votre prénom]

#### 6. Témoignage client — `starter:temoignage-client`
- **Description** : Raconter le parcours d'un client, avec son accord, et inviter à un échange.
- **Objet** : `Comment [Prénom du client] a [résultat obtenu]`
- **Aperçu** : `Une histoire vraie, partagée avec l'accord de la personne.`
- **Blocs** :
  - `LOGO`
  - `TITRE` L'histoire de [Prénom du client]
  - `§` Bonjour {prénom},
  - `§` Aujourd'hui, je laisse la parole à [Prénom du client], que j'ai accompagné(e) pendant [durée]. Je partage son histoire avec son accord.
  - `TITRE` Le point de départ
  - `§` [Sa situation avant l'accompagnement, en deux phrases.]
  - `TITRE` Ce que nous avons travaillé
  - `§` [Les deux ou trois étapes clés de l'accompagnement.]
  - `TITRE` Aujourd'hui
  - `§` _« [Citation du client, avec ses propres mots.] »_
  - `§` – [Prénom du client], [métier ou situation]
  - `———`
  - `§` Si son histoire vous parle, parlons de la vôtre.
  - `BOUTON` Réserver un appel découverte → `https://lien-a-remplacer.invalid/prise-de-rendez-vous`
  - `§` À bientôt,
  - `§` [Votre prénom]

#### 7. Merci après une séance — `starter:merci-apres-seance`
- **Description** : Après une séance : remerciement, points clés, action et prochain rendez-vous.
- **Objet** : `Merci {{prenom}} pour notre séance`
- **Aperçu** : `Ce que nous avons vu ensemble et votre prochaine étape.`
- **Blocs** :
  - `LOGO`
  - `TITRE` Merci pour cette séance
  - `§` Bonjour {prénom},
  - `§` Merci pour votre confiance et pour la qualité de nos échanges du [date de la séance].
  - `TITRE` Ce que nous avons vu
  - `•` [Point clé 1]
  - `•` [Point clé 2]
  - `•` [Point clé 3]
  - `TITRE` Votre action pour les prochains jours
  - `§` [Une action simple et concrète à réaliser avant notre prochaine séance.]
  - `§` Notre prochaine séance : **[date et heure]**.
  - `BOUTON` Réserver ma prochaine séance → `https://lien-a-remplacer.invalid/prise-de-rendez-vous`
  - `§` Entre deux séances, vous pouvez me répondre ici si une question se présente.
  - `§` À très bientôt,
  - `§` [Votre prénom]

Usage prévu de ce dernier : une Campagne à un seul destinataire (sélection d'un contact depuis la Liste, chemin existant « Envoyer une campagne »).

### 12 bis.6 Tests attendus (agent `qa`)

**Vitest** :
- `src/server/email/starter-templates.test.ts` (pur, sans base) : 7 Modèles ; clés uniques au format `^starter:[a-z0-9-]+$` ; noms uniques sans tenir compte de la casse ; chaque Modèle passe `campaignNameSchema` (nom), `emailSubjectSchema`, `emailPreviewTextSchema`, `emailContentSchema` (identifiants de blocs uniques dans le Modèle) ; chaque Modèle **se rend sans erreur** par `renderCampaignEmail` (marque et jeton de test, prénom présent **et** absent) ; le HTML et le texte rendus ne contiennent ni `{{`, ni « Bonjour , » ; `resolveSubject(subject, null, "")` ne commence pas par une ponctuation ; **chaque Modèle a au moins un emplacement** (`placeholderIssues` non vide) ; **toutes** les URL (boutons et `href`) sont des liens à remplacer (`isPlaceholderUrl` vrai) : aucune adresse réelle inventée.
- `src/lib/email-placeholders.test.ts` (pur) : détecte `[Date de l'atelier]` dans chaque zone (objet, aperçu, valeur de remplacement, titre, paragraphe, élément de liste, libellé de bouton) ; détecte un emplacement coupé entre deux empans (gras) ; ignore `[1]`, `[]`, `[ ]`, crochets sur deux lignes, plus de 200 caractères, nom de la Campagne ; `isPlaceholderUrl` vrai pour `https://lien-a-remplacer.invalid/x` et `https://EXEMPLE.INVALID`, faux pour `https://exemple.fr` et une chaîne illisible ; format exact des messages (singulier, pluriel, troncature à 3) ; **parité** : `draftIssues` et `launchIssues` produisent les mêmes messages d'emplacement pour un même contenu.
- `src/server/services/email-templates.test.ts` (intégration, `blm_test`) : `createCampaignFromStarter` crée un brouillon du workspace du contexte avec nom, objet, aperçu et contenu égaux à la constante, `template_id` nul, ciblage vide, `created_by` ; modifier ensuite la Campagne ne change pas la constante (comparaison avec un clone pris avant) ; `count(*)` de `email_templates` et de `interactions` inchangé ; clé inconnue ou absente → `VALIDATION` ; lecture seule → `FORBIDDEN` ; éditeur et admin → succès ; la Campagne créée n'est pas visible depuis un autre workspace (`NOT_FOUND`).
- `src/server/services/email-campaigns.test.ts` : lancement d'un brouillon issu d'un Modèle de départ (ciblage et Expéditeur valides) → `VALIDATION`, `launch_blocked`, `details.issues` contient les messages d'emplacement et de lien, **aucun** `email_messages` créé ; après remplacement des emplacements et du lien (`updateCampaign`) → lancement accepté ; `sendTestEmail` sur le brouillon non corrigé → succès.

**Playwright** (`e2e/email-starter-templates.spec.ts`, mode simulé) : connecté admin, Emails > Modèles → la section « Modèles de départ » montre 7 cartes → « Utiliser » sur « Invitation à un atelier » → l'éditeur s'ouvre sur un brouillon nommé « Invitation à un atelier » → choisir les destinataires → étape Envoi : « Envoyer » désactivé, la liste montre « Le contenu contient … emplacements à remplacer » et « Le bouton « Je m'inscris » pointe vers un lien à remplacer » → remplacer le titre, l'objet, les textes entre crochets et le lien par `https://exemple.fr/atelier` → les problèmes disparaissent, l'envoi simulé aboutit. Second parcours : « Nouvelle campagne » sans aucun Modèle du workspace ouvre le dialogue et propose les Modèles de départ ; lecture seule : section visible, aucun bouton « Utiliser ». Vérifier le rendu réel (capture).

### 12 bis.7 Remarque transmise (hors périmètre, non tranchée ici)

`cleanPunctuation` (`src/lib/email-variables.ts`), appliquée à l'objet et au texte brut des e-mails, retire l'espace placée **avant** `; : ! ?` (« Bonjour, ravie ! » devient « ravie! », comportement figé par un test). C'est contraire à la typographie française et touche **toutes** les Campagnes. Correctif proposé : ne retirer l'espace que devant `,` et `.`. Les objets des Modèles de départ évitent `: ? !` en attendant ; les textes des blocs (HTML) ne sont pas concernés.

---

## 13. Lot 3 — Épic 3.1 Séquences automatisées

**Statut :** proposée le 2026-12-03 par l'agent `architect`, **validée par l'utilisateur le même jour** (les 6 points du §13.10 acceptés) ; décisions et alternatives dans l'**ADR 009 (Accepté)**. Schéma Drizzle et migration `0007_sequences_emails` en cours via `/migrate-db`.

### 13.1 Schéma de données

Fichier `src/db/schema/email-sequences.ts` (nouveau, exporté par `index.ts`) pour les quatre tables ; `email-messages.ts` modifié. Mêmes conventions : UUID, `workspace_id` + clés composites `(workspace_id, id)`, valeurs énumérées en `text` + CHECK généré depuis `src/db/constants.ts` (helper `inList`), `updated_at` avec `$onUpdate`. **Aucun `;` littéral dans une expression SQL du schéma** (incident `0005`).

**Constantes** (`src/db/constants.ts`, ajouts **en fin** des listes existantes pour ne pas réordonner leur CHECK) :
```ts
EMAIL_SEQUENCE_STATUSES = ["draft", "active", "paused"]
EMAIL_SEQUENCE_PAUSE_REASONS = ["manual", "trigger_deleted"]
EMAIL_SEQUENCE_TRIGGER_TYPES = ["tag_added", "quiz_completed"]
EMAIL_ENROLLMENT_STATUSES = ["active", "completed", "exited"]
EMAIL_ENROLLMENT_EXIT_REASONS = ["unsubscribed", "unreachable", "unknown_consent", "invalid_email"]
EMAIL_MESSAGE_KINDS = ["campaign", "test", "sequence"]                        // + "sequence"
EMAIL_SKIP_REASONS = [...existants, "campaign_cancelled", "too_late", "step_removed"] // + 2 en fin
EMAIL_SEQUENCE_NAME_MAX_LENGTH = 120
EMAIL_SEQUENCE_SEND_HOUR_MIN = 6, EMAIL_SEQUENCE_SEND_HOUR_MAX = 21, EMAIL_SEQUENCE_SEND_HOUR_DEFAULT = 9
EMAIL_SEQUENCE_DELAY_DAYS_MAX = 365
EMAIL_SEQUENCE_STEPS_MAX = 20, EMAIL_SEQUENCES_MAX = 50
EMAIL_SEQUENCE_MAX_LATENESS_DAYS = 7
```

**`email_sequences`**

| Colonne | Type | Contrainte |
|---|---|---|
| `id` | `uuid` | PK, `defaultRandom()` |
| `workspace_id` | `uuid NOT NULL` | FK `organization.id` `cascade` |
| `name` | `text NOT NULL` | `email_sequences_name_ck` : `char_length(btrim(name)) BETWEEN 1 AND 120 AND char_length(name) <= 120` |
| `status` | `text NOT NULL DEFAULT 'draft'` | `email_sequences_status_ck` (liste) |
| `paused_reason` | `text NULL` | `email_sequences_paused_reason_ck` (nul ou liste) |
| `trigger_type` | `text NULL` | `email_sequences_trigger_type_ck` (nul ou liste) |
| `trigger_tag_id` | `uuid NULL` | **sans FK** (ADR 009 §1) |
| `trigger_quiz_id` | `uuid NULL` | **sans FK** |
| `send_hour` | `smallint NOT NULL DEFAULT 9` | `email_sequences_send_hour_ck` : `BETWEEN 6 AND 21` |
| `first_activated_at`, `activated_at`, `paused_at` | `timestamptz NULL` | |
| `activated_by`, `created_by` | `uuid NULL` | FK `user.id` `set null` |
| `created_at`, `updated_at` | `timestamptz NOT NULL DEFAULT now()` | |

CHECK supplémentaires : `email_sequences_trigger_ck` : `(trigger_type IS NULL AND trigger_tag_id IS NULL AND trigger_quiz_id IS NULL) OR (trigger_type = 'tag_added' AND trigger_tag_id IS NOT NULL AND trigger_quiz_id IS NULL) OR (trigger_type = 'quiz_completed' AND trigger_quiz_id IS NOT NULL AND trigger_tag_id IS NULL)` ; `email_sequences_trigger_required_ck` : `status = 'draft' OR trigger_type IS NOT NULL` ; `email_sequences_paused_ck` : `(status = 'paused') = (paused_reason IS NOT NULL) AND (status <> 'paused' OR paused_at IS NOT NULL)` ; `email_sequences_activated_ck` : `(status <> 'active' OR activated_at IS NOT NULL) AND (status = 'draft' OR first_activated_at IS NOT NULL)`.
Contraintes et index : `unique email_sequences_workspace_id_uq (workspace_id, id)` ; `index email_sequences_workspace_updated_idx (workspace_id, updated_at DESC)` (liste) ; `index email_sequences_active_trigger_idx (workspace_id, trigger_type) WHERE status = 'active'` (inscription).

**`email_sequence_steps`** (un e-mail de la Séquence ; « étape » n'apparaît jamais dans l'interface, ADR 009 §1)

| Colonne | Type | Contrainte |
|---|---|---|
| `id` | `uuid` | PK |
| `workspace_id` | `uuid NOT NULL` | FK `organization` `cascade` |
| `sequence_id` | `uuid NOT NULL` | FK composite `email_sequence_steps_sequence_fk (workspace_id, sequence_id) → email_sequences (workspace_id, id)` `cascade` |
| `position` | `integer NOT NULL` | `>= 0` ; ordre d'affichage et d'envoi, contigu parmi les e-mails non supprimés (maintenu par le service ; **pas d'unicité** : les e-mails supprimés gardent leur dernière position) |
| `delay_days` | `integer NOT NULL DEFAULT 0` | `BETWEEN 0 AND 365` (0 = immédiatement après l'e-mail précédent ou l'inscription) |
| `subject` | `text NOT NULL DEFAULT ''` | copie de `email_campaigns_subject_ck` (≤ 200, `!~ '[\r\n]'`) |
| `preview_text` | `text NULL` | nul ou ≤ 150 |
| `content` | `jsonb NOT NULL DEFAULT '{"version":1,"firstNameFallback":"","blocks":[]}'` | `jsonb_typeof(content) = 'object'` (le Zod `emailContentSchema` fait foi) |
| `revision` | `integer NOT NULL DEFAULT 1` | `>= 1` ; +1 à chaque changement d'objet, d'aperçu ou de contenu |
| `deleted_at` | `timestamptz NULL` | suppression douce |
| `created_at`, `updated_at` | `timestamptz NOT NULL DEFAULT now()` | |

`unique email_sequence_steps_workspace_id_uq (workspace_id, id)` ; `index email_sequence_steps_workspace_sequence_position_idx (workspace_id, sequence_id, position)`.

**`email_sequence_step_versions`** (contenu réellement envoyé, immuable)

| Colonne | Type | Contrainte |
|---|---|---|
| `id` | `uuid` | PK |
| `workspace_id` | `uuid NOT NULL` | FK `organization` `cascade` |
| `step_id` | `uuid NOT NULL` | FK composite `(workspace_id, step_id) → email_sequence_steps` `cascade` |
| `revision` | `integer NOT NULL` | `>= 1` |
| `subject`, `preview_text`, `content` | comme `email_sequence_steps` | mêmes CHECK |
| `created_at` | `timestamptz NOT NULL DEFAULT now()` | |

`unique (workspace_id, id)` ; **`unique email_sequence_step_versions_step_revision_uq (workspace_id, step_id, revision)`** (création concurrente sans doublon : `ON CONFLICT DO NOTHING`).

**`email_sequence_enrollments`**

| Colonne | Type | Contrainte |
|---|---|---|
| `id` | `uuid` | PK |
| `workspace_id` | `uuid NOT NULL` | FK `organization` `cascade` |
| `sequence_id` | `uuid NOT NULL` | FK composite → `email_sequences` `cascade` |
| `contact_id` | `uuid NOT NULL` | FK composite → `contacts (workspace_id, id)` `cascade` (droit à l'effacement) |
| `status` | `text NOT NULL DEFAULT 'active'` | liste |
| `exit_reason` | `text NULL` | nul ou liste |
| `next_step_id` | `uuid NULL` | FK composite `(workspace_id, next_step_id) → email_sequence_steps` **`no action`** (une Séquence supprimée efface e-mails et inscriptions dans la même instruction ; vérifié par Vitest) |
| `anchor_at` | `timestamptz NOT NULL` | point de départ du délai de l'e-mail suivant |
| `next_due_at` | `timestamptz NULL` | échéance de l'e-mail suivant |
| `enrolled_at` | `timestamptz NOT NULL DEFAULT now()` | |
| `completed_at`, `exited_at` | `timestamptz NULL` | |
| `updated_at` | `timestamptz NOT NULL DEFAULT now()` | |

CHECK : `email_sequence_enrollments_status_ck`, `email_sequence_enrollments_exit_reason_ck` (listes) ; `email_sequence_enrollments_exit_ck` : `(status = 'exited') = (exit_reason IS NOT NULL) AND (status <> 'exited' OR exited_at IS NOT NULL)` ; `email_sequence_enrollments_completed_ck` : `status <> 'completed' OR completed_at IS NOT NULL` ; `email_sequence_enrollments_next_ck` : `(next_step_id IS NULL) = (next_due_at IS NULL) AND (status = 'active' OR next_step_id IS NULL)`.
Contraintes et index : `unique (workspace_id, id)` ; **`unique email_sequence_enrollments_once_uq (workspace_id, sequence_id, contact_id)`** ; `index email_sequence_enrollments_due_idx (next_due_at) WHERE status = 'active' AND next_due_at IS NOT NULL` (**global, sans `workspace_id` en tête, volontairement** : l'ordonnanceur du cron parcourt tous les workspaces, comme `email_messages_due_idx`) ; `index email_sequence_enrollments_workspace_contact_active_idx (workspace_id, contact_id) WHERE status = 'active'` (sorties) ; `index email_sequence_enrollments_workspace_sequence_status_idx (workspace_id, sequence_id, status)` (décomptes, liste des inscrits).

**`email_messages` (modifiée)**
- `campaign_id` : `DROP NOT NULL`.
- Colonnes ajoutées, toutes `uuid NULL` : `sequence_id`, `sequence_step_id`, `sequence_step_version_id`, `enrollment_id`.
- FK composites `cascade` : `email_messages_sequence_fk (workspace_id, sequence_id) → email_sequences`, `email_messages_sequence_step_fk (workspace_id, sequence_step_id) → email_sequence_steps`, `email_messages_sequence_step_version_fk (workspace_id, sequence_step_version_id) → email_sequence_step_versions`, `email_messages_enrollment_fk (workspace_id, enrollment_id) → email_sequence_enrollments`.
- CHECK régénérés : `email_messages_kind_ck` (+ `sequence`), `email_messages_skip_reason_ck` (+ `too_late`, `step_removed`).
- CHECK ajoutés :
  - `email_messages_parent_ck` : `num_nonnulls(campaign_id, sequence_id) = 1 AND (kind <> 'campaign' OR campaign_id IS NOT NULL)` ;
  - `email_messages_sequence_shape_ck` : `(kind = 'sequence') = (enrollment_id IS NOT NULL) AND (sequence_id IS NULL) = (sequence_step_id IS NULL) AND (sequence_step_version_id IS NULL OR sequence_step_id IS NOT NULL) AND (kind <> 'sequence' OR status IN ('queued', 'skipped', 'cancelled') OR sequence_step_version_id IS NOT NULL)`.
  - `email_messages_kind_shape_ck` existant inchangé (un message de Séquence a un contact et pas d'adresse stockée).
- Index ajoutés : `email_messages_workspace_sequence_step_status_idx (workspace_id, sequence_id, sequence_step_id, status) WHERE sequence_id IS NOT NULL` (statistiques, page d'une Séquence) ; `email_messages_workspace_enrollment_pending_idx (workspace_id, enrollment_id) WHERE enrollment_id IS NOT NULL AND status IN ('queued', 'sending')` (garde d'ordre de l'ordonnanceur).
- `dedupe_key` : `sequence:<enrollmentId>:<stepId>` (message réel) ; `test:sequence:<stepId>:<uuid>` (test).

`interactions_type_ck` : **inchangé** (`sequence_entered`, `sequence_exited` présents depuis `0005`).

### 13.2 Schémas Zod (`src/server/schemas/email-sequences.ts`)

Réutilise `emailSubjectSchema`, `emailPreviewTextSchema`, `emailContentSchema` : **aucune règle de contenu propre aux Séquences**.
```ts
sequenceNameSchema    = /* mêmes règles que campaignNameSchema, ≤ 120 */
sequenceIdSchema      = z.object({ sequenceId: z.uuid() })
stepRefSchema         = z.object({ sequenceId: z.uuid(), stepId: z.uuid() })
createSequenceSchema  = z.object({ name: sequenceNameSchema.default("Nouvelle séquence") })
renameSequenceSchema  = z.object({ sequenceId: z.uuid(), name: sequenceNameSchema })
sequenceTriggerSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("tag_added"), tagId: z.uuid() }),
  z.object({ type: z.literal("quiz_completed"), quizId: z.uuid() }),
])
updateSequenceSettingsSchema = z.object({
  sequenceId: z.uuid(),
  trigger: sequenceTriggerSchema.optional(),
  sendHour: z.int().min(6).max(21).optional(),
})
addStepSchema    = z.object({ sequenceId: z.uuid(), afterStepId: z.uuid().nullable(), delayDays: z.int().min(0).max(365).default(2) })
updateStepSchema = z.object({
  sequenceId: z.uuid(), stepId: z.uuid(),
  subject: emailSubjectSchema.optional(), previewText: emailPreviewTextSchema.nullable().optional(),
  content: emailContentSchema.optional(), delayDays: z.int().min(0).max(365).optional(),
})
moveStepSchema        = stepRefSchema.extend({ direction: z.enum(["up", "down"]) })
listEnrollmentsSchema = sequenceIdSchema.extend({
  status: z.enum(["all", "active", "completed", "exited"]).default("all"), page: z.int().min(1).default(1),
}) // 3.1b
```

### 13.3 Services

| Fichier | Fonctions | Rôle |
|---|---|---|
| `src/server/services/sequence-clock.ts` (nouveau) | `dueAtSql(anchor: SQL, delayDays: SQL, sendHour: SQL): SQL<Date>` ; `SEQUENCE_MAX_LATENESS_MS` | Règle unique de l'ADR 009 §3 : `CASE WHEN d = 0 THEN anchor ELSE (((anchor AT TIME ZONE 'Europe/Paris')::date + d) + make_time(h, 0, 0)) AT TIME ZONE 'Europe/Paris' END` |
| `src/server/services/email-sequences.ts` (nouveau) | `listSequences`, `getSequence` (e-mails non supprimés, libellé du déclencheur résolu ou « Étiquette supprimée » / « Quiz supprimé », décomptes), `createSequence`, `renameSequence`, `updateSequenceSettings`, `addStep`, `updateStep`, `moveStep`, `deleteStep`, `activateSequence`, `pauseSequence`, `deleteSequence` | CRUD et cycle de vie, tous filtrés par `workspace_id`, Séquence verrouillée `FOR UPDATE` dans chaque transaction d'écriture |
| `src/lib/email-sequence-rules.ts` (nouveau, pur, client et serveur) | `activationIssues({ sequence, steps, senderComplete, triggerExists, quizConsentReviewed, limits })` → `{ blocking: Issue[]; warnings: Issue[] }` ; `isSequenceEditable(status)` ; `describeDelay(delayDays, sendHour)` (« Immédiatement », « Attendre 2 jours, envoi à 9 h ») | Parité client/serveur comme `draftIssues` / `launchIssues` ; réutilise `placeholderIssues` et `findForbiddenTokens` |
| `src/server/services/sequence-enrollment.ts` (nouveau) | `enrollOnTagLinkedInTx(tx, workspaceId, tagId, contactIds, at?)`, `enrollOnQuizCompletedInTx(tx, workspaceId, quizId, contactId, at?)` → `{ enrolled: number }` ; `exitActiveEnrollmentsInTx(tx, workspaceId, { contactId } \| { enrollmentIds }, reason)` → nombre ; `pauseSequencesForDeletedTriggerInTx(tx, workspaceId, { tagId } \| { quizId })` → nombre ; `countSequencesUsingTrigger(workspaceId, ref)` (impact affiché avant suppression) | Inscription ensembliste (`INSERT … SELECT … ON CONFLICT DO NOTHING RETURNING` puis `INSERT INTO interactions … SELECT`), sorties et pauses ; **jamais** de `workspace_id` venu du navigateur |
| `src/server/services/sequence-scheduler.ts` (nouveau) | `advanceSequences({ workspaceId?, now, deadline, batchSize = 200 })` → `{ queued, exited, abandoned, reachedEnd }` ; `completeFinishedEnrollments(workspaceId?, now)` | ADR 009 §4 (réclamation `SKIP LOCKED`, éligibilité, retard, mise en file, avancement, fin) |
| `src/server/services/email-stats.ts` (modifié) | `countedMessage(kind: "campaign" \| "sequence")` (défaut `campaign`), agrégats partagés ; **nouveau** `getSequenceEngagement(ctx, sequenceId)` → par e-mail (`stepId`, `position`, `subject`, `EngagementStats`, `abandoned`) + inscriptions (`active`, `completed`, `exited` par motif) ; `listSequenceStats(ctx)` (inscrits et taux de clic par Séquence) | Mêmes définitions que 3.4 ; totaux de la vue d'ensemble inchangés (Campagnes) |
| `src/server/services/email-test.ts` (modifié) | `sendTestEmail` accepte un parent `{ campaignId } \| { sequenceId, stepId }` ; `renderSequenceStepPreview(ctx, { sequenceId, stepId, contactId? })` | Message `kind = 'test'` avec `sequence_id` + `sequence_step_id`, même limite (10 par heure), même pied de page, aucune Activité |

**Algorithme de `advanceSequences`** (une transaction par lot, aucun appel réseau) :
```sql
-- 1. Réclamation
SELECT e.id, e.workspace_id, e.sequence_id, e.contact_id, e.next_step_id, e.next_due_at,
       st.position, s.send_hour, <exclusionReasonSql sur c> AS reason
FROM email_sequence_enrollments e
JOIN email_sequences s ON s.workspace_id = e.workspace_id AND s.id = e.sequence_id AND s.status = 'active'
JOIN email_sequence_steps st ON st.workspace_id = e.workspace_id AND st.id = e.next_step_id
JOIN contacts c ON c.workspace_id = e.workspace_id AND c.id = e.contact_id
WHERE e.status = 'active' AND e.next_due_at <= :now [AND e.workspace_id = :ws]
  AND NOT EXISTS (SELECT 1 FROM email_messages m WHERE m.workspace_id = e.workspace_id
                  AND m.enrollment_id = e.id AND m.status IN ('queued', 'sending'))
ORDER BY e.next_due_at, e.id LIMIT :batch FOR UPDATE OF e SKIP LOCKED
```
2. `reason` non nul → `exitActiveEnrollmentsInTx(…, { enrollmentIds }, reason)` (Activité `sequence_exited`).
3. `:now − next_due_at > 7 jours` → `INSERT INTO email_messages (…, status 'skipped', skip_reason 'too_late')`.
4. Sinon → `INSERT INTO email_messages (kind 'sequence', sequence_id, sequence_step_id, enrollment_id, contact_id, dedupe_key, status 'queued', next_attempt_at :now) ON CONFLICT (workspace_id, dedupe_key) DO NOTHING`.
5. Avancement (cas 3 et 4) : `UPDATE email_sequence_enrollments SET anchor_at = :now, next_step_id = nxt.id, next_due_at = dueAtSql(:now, nxt.delay_days, s.send_hour)`, avec `nxt` = premier e-mail de la Séquence, non supprimé, de `position` supérieure (`LATERAL … ORDER BY position, id LIMIT 1`) ; sans suivant : `next_step_id = NULL, next_due_at = NULL`.
6. Fin d'exécution : `completeFinishedEnrollments` passe à `completed` les inscriptions `active` sans `next_step_id` et sans message `queued`/`sending`, et écrit `sequence_exited` (`reason: completed`) en bloc.

**Transitions de Séquence** (`UPDATE … WHERE workspace_id AND id AND status IN (…) RETURNING` : aucune ligne → `DUPLICATE` ou `NOT_FOUND`) :
- `activateSequence` : `draft | paused → active` ; `activationIssues` bloquants vides (sinon `VALIDATION`, `details.reason = "activation_blocked"`, `details.issues`) ; pose `activated_at = now`, `activated_by`, `first_activated_at = coalesce(…, now)`, efface `paused_reason` et `paused_at` ; renvoie les avertissements.
- `pauseSequence` : `active → paused` (`manual`, `paused_at`).
- `deleteSequence` (`delete`) : suppression (cascade : e-mails, versions, inscriptions, messages) ; Activités conservées ; journal `email.sequence.deleted` ; la confirmation annonce « N inscrits en cours ne recevront plus rien ; les statistiques seront supprimées ; l'historique des contacts est conservé ».
- **Modifiable** (`isSequenceEditable`) : `draft` et `paused`. En `active`, seul `renameSequence` est permis ; `updateStep`, `addStep`, `deleteStep`, `moveStep`, `updateSequenceSettings` → `VALIDATION`, `details.reason = "sequence_active"` (« Mettez la Séquence en pause pour la modifier »).
- `updateStep` : incrémente `revision` si objet, aperçu ou contenu changent ; changement de `delay_days` → recalcul des `next_due_at` des inscriptions actives dont `next_step_id` est cet e-mail (`dueAtSql(anchor_at, nouveau délai, send_hour)`) ; `updateSequenceSettings` avec `sendHour` → recalcul de toutes les inscriptions actives de la Séquence (jointure sur leur e-mail suivant).
- `addStep` (≤ 20 non supprimés ; `afterStepId` nul = en tête) : décale les positions suivantes ; puis rattache au nouvel e-mail les inscriptions actives qui pointaient vers l'e-mail **qui le suit** (ou, ajouté à la fin, celles sans e-mail suivant), échéance recalculée depuis leur `anchor_at`.
- `deleteStep` : Séquence jamais activée → suppression définitive ; sinon `deleted_at = now` ; inscriptions qui le pointaient → e-mail suivant (ou fin de parcours) ; messages `queued` de cet e-mail → `cancelled` / `step_removed` ; positions recompactées.
- `moveStep` : seulement si `first_activated_at IS NULL` (sinon `VALIDATION`, `reason = "reorder_locked"`).
- Limites : 50 Séquences par workspace (`reason = "sequence_limit"`), 20 e-mails par Séquence (`reason = "step_limit"`), contrôlées dans la transaction (dépassement de quelques unités sous écritures simultanées toléré : quota d'usage).

### 13.4 Server Actions (`src/server/actions/email-sequences.ts`)

Toutes via `runAction` (contexte → Zod → droit → ressource dans le workspace → logique → `revalidatePath(["/emails/sequences", "/emails"])`), retour `Result` de `src/lib/result.ts`.

| Action | Entrée | Droit | Retour |
|---|---|---|---|
| `listSequencesAction` | — | `read` | `Result<SequenceSummary[]>` (`id`, `name`, `status`, `pausedReason`, `triggerLabel`, `stepCount`, `enrolledTotal`, `enrolledActive`, `clickRate`, `updatedAt`) |
| `getSequenceAction` | `sequenceIdSchema` | `read` | `Result<SequenceDetail>` (Séquence, e-mails, statistiques par e-mail, décomptes, `activationIssues`) |
| `createSequenceAction` | `createSequenceSchema` | `write` | `Result<{ id }>` (brouillon avec un premier e-mail vide, `delay_days = 0`) |
| `renameSequenceAction` | `renameSequenceSchema` | `write` | `Result<{ id }>` |
| `updateSequenceSettingsAction` | `updateSequenceSettingsSchema` | `write` | `Result<{ id }>` ; Étiquette ou quiz relus dans le workspace (`NOT_FOUND` sinon) |
| `addSequenceStepAction`, `updateSequenceStepAction`, `moveSequenceStepAction`, `deleteSequenceStepAction` | §13.2 | `write` | `Result<{ id }>` |
| `sendSequenceStepTestAction` | `stepRefSchema` | `write` | `Result<TestEmailResult>` (non bloqué par les emplacements, comme les Campagnes) |
| `previewSequenceStepAction` | `stepRefSchema` + `contactId?` | `read` | `Result<RenderedPreview>` (aucune écriture) |
| `activateSequenceAction` | `sequenceIdSchema` | **`send`** | `Result<{ id; warnings: string[] }>` |
| `pauseSequenceAction` | `sequenceIdSchema` | **`send`** | `Result<{ id }>` |
| `deleteSequenceAction` | `sequenceIdSchema` | `delete` | `Result<{ id; activeEnrollments: number }>` |
| `listSequenceEnrollmentsAction` (3.1b) | `listEnrollmentsSchema` | `read` | `Result<Page<EnrollmentItem>>` (contact, statut, motif, e-mail suivant, échéance, dates) |

Codes : `UNAUTHORIZED`, `FORBIDDEN`, `VALIDATION` (`details.reason` ∈ `activation_blocked`, `sequence_active`, `reorder_locked`, `sequence_limit`, `step_limit`, `content_invalid`), `NOT_FOUND`, `DUPLICATE` (`already_active`, `already_paused`), `INTERNAL`. Messages français dans `src/lib/email-ui.ts` (`describeSequenceError`).

### 13.5 Points d'accroche dans le code existant

| Fichier | Fonction | Modification |
|---|---|---|
| `src/server/services/contacts.ts` | `addTagToContact` | si `inserted.length > 0` : `enrollOnTagLinkedInTx(tx, ctx.workspaceId, tagId, [contactId])` dans la même transaction ; retour `{ tags, enrolled }` |
| `src/server/actions/contacts.ts` | action d'ajout d'Étiquette | `enrolled > 0` ⇒ `after(() => dispatchEmails({ workspaceId }))` |
| `src/server/services/contact-bulk.ts` | `bulkAddTag` | après l'instruction CTE : `enrollOnTagLinkedInTx(tx, ctx.workspaceId, tag.id, inserted.rows.map((r) => r.contact_id))` (même transaction `repeatable read`) ; `BulkResult` gagne `enrolled?` |
| `src/server/actions/contact-bulk.ts` | action groupée « Ajouter une Étiquette » | `after()` si `enrolled > 0` |
| `src/server/services/public-quiz.ts` | `writeCaptureInTx` | C2 : si `linked.length > 0`, `enrollOnTagLinkedInTx(tx, ctx.workspaceId, tag.id, [contactId])` ; après C4 : `enrollOnQuizCompletedInTx(tx, ctx.workspaceId, quiz.quizId, contactId)` ; retour `{ created, enrolled }`, remonté par `completeQuizSubmission` et `captureQuizSubmission` |
| `src/app/api/public/q/[slug]/route.ts` | branches `complete` et `capture` | `enrolled > 0` ⇒ `after(() => dispatchEmails({ workspaceId: quiz.workspaceId, deadlineMs: 20_000 }))` (workspace du quiz résolu par le serveur) |
| `src/server/services/consent.ts` | `withdrawConsentInTx` | quand `changed` : après l'annulation des messages, `exitActiveEnrollmentsInTx(tx, workspaceId, { contactId }, "unsubscribed")` ; `WithdrawOrigin` : `campaignId` nullable, + `sequenceId`, `stepId` |
| `src/server/services/email-webhook.ts` | `applyResendEvent` | sélection du message : + `sequenceId`, `sequenceStepId` ; métadonnées `email_bounced`, `email_clicked` et origine de la plainte : + `sequenceId`, `stepId` ; rebond permanent avec `marked.length > 0` : `exitActiveEnrollmentsInTx(…, { contactId }, "unreachable")` |
| `src/server/services/email-dispatch.ts` | `dispatchEmails` | étape 0 : `advanceSequences({ workspaceId, now, deadline })` après `reclaimStuck` ; fin : `completeFinishedEnrollments` après `completeFinishedCampaigns` |
| | `workspacesWithDueMessages`, `claimBatch`, `processOneBatch` (requête `due`) | `LEFT JOIN email_campaigns c … LEFT JOIN email_sequences s …` ; condition `((m.campaign_id IS NOT NULL AND c.status = 'sending') OR (m.sequence_id IS NOT NULL AND s.status = 'active'))` ; tri `(m.sequence_id IS NULL), coalesce(c.launched_at, m.created_at), m.dispatch_batch_id NULLS LAST, m.id` (Séquences d'abord, point 3) |
| | `claimBatch` | (a) message de Séquence créé depuis plus de 7 jours → `skipped` / `too_late` + re-cadencement de l'inscription ; (b) version : `INSERT INTO email_sequence_step_versions … SELECT … FROM email_sequence_steps WHERE id IN (…) ON CONFLICT DO NOTHING`, puis `sequence_step_version_id = coalesce(sequence_step_version_id, version de la révision courante)` ; (c) message de Séquence `skipped` pour non-éligibilité → `exitActiveEnrollmentsInTx(…, { enrollmentIds }, motif)` ; `ClaimedRow` gagne `sequenceId`, `stepId`, `stepVersionId`, `enrollmentId`, et `campaignId: string \| null` |
| | `loadCampaigns` → `loadMessageContents` | contenu par Campagne (inchangé) **ou** par version d'e-mail de Séquence, avec la marque courante (`loadBrandSnapshot`) |
| | `persistOutcomes` | Activité `email_sent` : `content` = objet de la version, `metadata` de l'ADR 009 §10 |
| `src/server/services/tags.ts` | `deleteTag` | avant `tx.delete(tags)` : `pauseSequencesForDeletedTriggerInTx(tx, ctx.workspaceId, { tagId: id })` ; retour `{ id, removedLinks, pausedSequences }` ; le dialogue de suppression d'Étiquette affiche l'impact (`countSequencesUsingTrigger`) |
| `src/server/services/quizzes.ts` | `deleteQuiz`, `getQuizDeletionImpact` | même mise en pause ; `QuizDeletionImpact` gagne `pausedSequences` |
| `src/server/services/email-stats.ts` | `countedMessage` | paramètre `kind` (défaut `campaign` : comportement actuel inchangé) |
| `src/server/services/email-campaigns.ts` | `listCampaignMessages`, `getSimulatedMessage`, `getCampaign` | typage `campaignId` nullable ; ces requêtes filtrent déjà `campaign_id = :id` (aucun message de Séquence n'y apparaît) |
| `src/app/(dashboard)/contacts/[id]/_components/activity-helpers.ts` | rendu du fil | `sequence_entered` (« Entrée dans la Séquence X »), `sequence_exited` (« Sortie de la Séquence X : terminée / désinscription / adresse injoignable / consentement inconnu / adresse invalide »), `email_sent` de Séquence (lien vers `/emails/sequences/[id]`) ; libellés dans `src/lib/labels.ts`. À vérifier au passage : `email_sent` lit l'objet dans `metadata.subject` alors que l'exécuteur l'écrit dans `content` |
| `src/app/(dashboard)/emails/page.tsx` | panneau « Bientôt » | lien vers `/emails/sequences` (au lieu de l'aperçu) ; panneau « Séquences actives » réel au sous-lot 3.1b |

### 13.6 Écrans

- **Emails > Séquences** (`src/app/(dashboard)/emails/sequences/page.tsx`) : en-tête « Séquences » et description de la maquette ; bouton « Nouvelle séquence » (`write`) ; tableau TanStack (Séquence, Déclencheur, E-mails, Inscrits en cours / total, Clics, Statut), **sans colonne Ouvertures** tant que le réglage est désactivé ; statuts « Brouillon », « Active », « En pause », « En pause : déclencheur supprimé » (badge d'alerte) ; état vide (« Aucune Séquence. Une Séquence envoie automatiquement une suite d'e-mails quand un contact reçoit une Étiquette ou termine un quiz. ») ; états chargement et erreur existants.
- **Parcours d'une Séquence** (`emails/sequences/[id]/page.tsx`), direction de `sequence-flow.tsx` **sans nœud « Action »** : carte Déclencheur (« Une Étiquette est ajoutée » + sélecteur d'Étiquette, ou « Un quiz est terminé » + sélecteur de quiz ; heure d'envoi) ; pour chaque e-mail, la pastille d'attente (`describeDelay`) puis la carte e-mail (objet, Envoyés / Délivrés / Clics / Désinscriptions, « Abandonnés » s'il y en a ; Modifier, Aperçu, Test, Supprimer) ; « Ajouter un e-mail » entre deux cartes et à la fin (brouillon ou pause) ; panneau Inscriptions (en cours, terminées, sorties par motif) ; actions Activer / Mettre en pause / Réactiver (admin), Supprimer (admin, `DeleteConfirmationDialog`) ; bandeau « Séquence active : mettez-la en pause pour la modifier » ; bandeau « L'Étiquette du déclencheur a été supprimée : choisissez un autre déclencheur puis réactivez ». **Dialogue d'activation** : problèmes bloquants (liens « Corriger »), avertissements, et la phrase « Seuls les contacts qui recevront l'Étiquette (ou termineront le quiz) **après** l'activation seront inscrits ».
- **Éditeur d'un e-mail de Séquence** (`emails/sequences/[id]/e-mails/[stepId]/page.tsx`) : **réutilise** `block-editor.tsx`, `spans-editor.tsx`, `email-preview.tsx`, `test-email-button.tsx` (déplacés dans `src/components/emails/` puisqu'une seconde page les réutilise, règle de `code-style.md`) ; champs Objet, Texte d'aperçu, Délai (« Attendre N jours » / « Immédiatement ») ; enregistrement automatique en brouillon et en pause ; lecture seule si la Séquence est active ; problèmes de cet e-mail issus du même `activationIssues`. « Partir d'un Modèle » : sous-lot 3.1b.
- **Fiche contact** : Activités d'entrée, de sortie et d'envoi (§13.5).
- **Navigation** : bouton ou onglet « Séquences » dans l'en-tête des pages Emails (comme « Modèles ») ; l'aperçu `/apercu/emails/sequences` reste une maquette.
- Mobile : liste et parcours se **lisent** sur téléphone ; la rédaction est pensée pour ordinateur (comme les Campagnes). Vérifier le rendu réel (captures), pas seulement le code.

### 13.7 Tests attendus (agent `qa`)

**Vitest d'intégration** (base `blm_test`, deux workspaces, `FakeTransport`, horloge `now` injectée ; **jamais en même temps que Playwright**) :
- `sequence-clock.test.ts` : `dueAtSql` en base : délai 0 = point de départ ; 1, 2, 5 jours à 9 h de Paris ; inscription à 23 h 30 de Paris ; passage à l'heure d'été et d'hiver (derniers dimanches de mars et d'octobre) ; heures 6 et 21.
- `sequence-enrollment.test.ts` : Étiquette ajoutée (fiche, action groupée de 400 contacts, profil de quiz) → une inscription et une Activité `sequence_entered` par contact ; liaison déjà existante → aucune ; Étiquette retirée puis remise → toujours une seule inscription (unicité en base) ; Séquence en brouillon ou en pause → personne ; contacts étiquetés **avant** l'activation → non inscrits ; quiz terminé (deux modes de capture) → inscription ; **isolation** : l'événement d'un workspace n'inscrit personne dans une Séquence d'un autre (Étiquette homonyme) ; la base refuse une inscription mêlant deux workspaces (`23503`).
- `sequence-scheduler.test.ts` (horloge simulée) : suite J0 / J2 / J5 → messages mis en file aux bonnes échéances, un seul à la fois par inscription ; contact sans consentement, premier e-mail immédiat → inscrit puis sorti `unknown_consent`, **aucun** message ; désinscription au jour 3 → inscription sortie, e-mail de J5 jamais créé ; plafond atteint → e-mail suivant retardé (garde d'ordre) ; pause de 3 jours puis réactivation → au plus un e-mail par inscription, aucune rafale ; pause de 10 jours → `too_late` tracé, e-mail suivant re-cadencé depuis la reprise ; fin de parcours → `completed` + `sequence_exited` (`completed`) **après** le dernier envoi ; deux exécutions simultanées → aucune inscription traitée deux fois, aucun doublon (`dedupe_key`) ; interruption entre deux lots → reprise sans doublon.
- `email-dispatch.test.ts` (ajouts) : messages de Séquence et de Campagne dans la même file, **Séquences servies d'abord** sous plafond ; Séquence en pause → rien n'est réclamé ; version figée à la première réclamation et identique aux réessais (même `idempotencyKey`, même contenu) ; contenu modifié entre deux inscrits → le second reçoit la nouvelle révision, le premier garde la sienne (deux versions) ; message de Séquence vieux de 8 jours → `too_late` ; Activité `email_sent` avec `sequenceId`, `stepId`, `stepVersionId` et l'objet de la version ; non-régression complète des Campagnes.
- `email-sequences.test.ts` (service) : création, ajout / suppression / déplacement d'e-mails, limites 20 et 50 ; Séquence active non modifiable (`sequence_active`) sauf le nom ; suppression d'un e-mail programmé → message en file `cancelled` / `step_removed`, inscriptions passées à l'e-mail suivant ; ajout d'un e-mail → appliqué aux inscrits qui n'ont pas atteint sa place, pas aux terminés ; délai ou heure modifiés → `next_due_at` recalculés ; activation : chaque contrôle bloquant (dont emplacements `[…]` et liens `.invalid` de chaque e-mail, Expéditeur incomplet, déclencheur supprimé) et avertissements (texte de quiz non confirmé) ; double activation → `DUPLICATE` ; `deleteTag` du déclencheur → Séquence `paused` / `trigger_deleted`, inscriptions intactes, rien n'est envoyé ; idem `deleteQuiz` ; **suppression d'une Séquence avec inscriptions et messages** acceptée (cascades + `next_step_id` `NO ACTION`), Activités conservées ; **suppression d'un workspace** possédant Séquences, inscriptions et messages acceptée ; suppression d'un contact inscrit → inscription et messages supprimés.
- **Rôles** : lecture seule refusée partout sauf lecture et aperçu ; éditeur refusé sur activer, mettre en pause, supprimer ; admin autorisé.
- **Isolation** (`email-sequences-isolation.test.ts`) : liste, détail, modification, activation, statistiques, inscrits d'une Séquence de B → `NOT_FOUND` pour A ; `updateSequenceSettings` avec une Étiquette ou un quiz de B → `NOT_FOUND` ; message, version ou inscription mêlant deux workspaces refusés par la base.
- **Sorties** : désinscription par le jeton d'un message de Séquence → `unsubscribed_at` sur ce message, inscription `exited` / `unsubscribed`, une Activité ; plainte (webhook) → idem ; rebond permanent → `exited` / `unreachable` ; seconde désinscription → aucune Activité de plus.
- **Statistiques** : `getSequenceEngagement` cohérent avec `getCampaignEngagement` pour un même jeu de messages (mêmes définitions, taux sur les délivrés, « — » si nul) ; tests et messages simulés exclus selon la même règle ; la vue d'ensemble ne compte pas les Séquences.
- **Contrôles du schéma qui impliquent une suppression** (impossibles en shell à cause du hook) : suppression d'une Séquence, d'un workspace, d'un contact inscrit (ci-dessus).
- **Journaux** : aucune adresse, aucun objet ni contenu dans `email.sequence.*`.

**Playwright** (`e2e/email-sequences.spec.ts`, mode simulé) : admin : créer « Bienvenue quiz », déclencheur « Étiquette du profil », trois e-mails (immédiat, 2 jours, 3 jours), activer (problèmes bloquants listés tant qu'un emplacement subsiste) ; une répondante **consentante** termine le quiz public → la fiche montre « Entrée dans la Séquence » puis « E-mail envoyé » (simulé) ; une répondante **sans consentement** → « Entrée » puis « Sortie : consentement inconnu », aucun e-mail ; avancer l'horloge par un appel direct de `dispatchEmails({ now })` depuis l'utilitaire de test (aucune route de test en production, aucune attente réelle) → deuxième e-mail ; se désinscrire depuis le lien du message simulé → « Sortie : désinscription » ; mettre en pause → bandeau, éditeur modifiable ; éditeur : rédige, ne voit pas « Activer » ; lecture seule : aucun bouton. Captures du rendu réel.

### 13.8 Découpage en sous-lots

| Sous-lot | Contenu | Critères couverts |
|---|---|---|
| **3.1a — plus petit lot utile** (« la Séquence de bienvenue après le quiz ») | Migration `0007` ; constantes ; services (horloge, inscription, ordonnanceur, CRUD, activation, pause, suppression) ; accroches §13.5 ; liste, parcours avec statistiques par e-mail et décomptes d'inscriptions, éditeur d'e-mail réutilisé, dialogue d'activation ; modification **en pause seulement** ; Activités ; tests §13.7 | PRD §7.4 : tous |
| **3.1b — confort** | Liste paginée des inscrits (motif, prochaine échéance) ; panneau « Séquences actives » réel de la vue d'ensemble ; « Partir d'un Modèle » pour un e-mail de Séquence (copie, sans compteur) ; « voir l'e-mail tel qu'envoyé » depuis la fiche (rendu de la version) ; dupliquer une Séquence ; **modification en direct** d'une Séquence active (admin, enregistrement explicite, contrôles bloquants à l'enregistrement) si l'utilisateur la veut | PRD §2 F (« suivre qui y est inscrit »), §6.2 (panneau) |

### 13.9 Plan de migration `0007_sequences_emails` (via `/migrate-db`, une transaction)

**Ne générer et n'appliquer qu'après validation de l'ADR 009 par l'utilisateur.** Étapes : écrire `src/db/schema/email-sequences.ts`, modifier `email-messages.ts` et `constants.ts` ; corriger les types (`campaignId: string | null`) jusqu'à `npx tsc --noEmit` vert ; `npm run db:generate` ; **relire le SQL** ; appliquer sur `blm_dev` puis `blm_test`. Jamais de synchronisation directe du schéma (commande interdite par le hook).

**Opérations SQL attendues, dans l'ordre :**
1. `CREATE TABLE email_sequences` (colonnes §13.1, 9 CHECK, unique `(workspace_id, id)`), FK `organization` (`cascade`) et `user` (`set null` ×2) ; 2 index dont le partiel `WHERE status = 'active'`.
2. `CREATE TABLE email_sequence_steps` (6 CHECK, unique), FK composite vers `email_sequences` (`cascade`) ; index de position.
3. `CREATE TABLE email_sequence_step_versions` (4 CHECK, uniques `(workspace_id, id)` et `(workspace_id, step_id, revision)`), FK composite vers les e-mails (`cascade`).
4. `CREATE TABLE email_sequence_enrollments` (5 CHECK, uniques `(workspace_id, id)` et `(workspace_id, sequence_id, contact_id)`), FK composites vers Séquence (`cascade`), contact (`cascade`), e-mail suivant (`no action`) ; 3 index dont 2 partiels.
5. `ALTER TABLE email_messages ALTER COLUMN campaign_id DROP NOT NULL`.
6. `ALTER TABLE email_messages ADD COLUMN` `sequence_id`, `sequence_step_id`, `sequence_step_version_id`, `enrollment_id` (`uuid`, nullables, sans défaut : catalogue seulement).
7. `ALTER TABLE email_messages ADD CONSTRAINT` les 4 FK composites (`cascade`) ; colonnes toutes nulles : validation immédiate.
8. `ALTER TABLE email_messages DROP CONSTRAINT email_messages_kind_ck` puis `ADD … CHECK (kind IN ('campaign', 'test', 'sequence'))` ; idem `email_messages_skip_reason_ck` (+ `'too_late'`, `'step_removed'`) ; `ADD CONSTRAINT email_messages_parent_ck`, `email_messages_sequence_shape_ck`.
9. `CREATE INDEX email_messages_workspace_sequence_step_status_idx … WHERE sequence_id IS NOT NULL` ; `CREATE INDEX email_messages_workspace_enrollment_pending_idx … WHERE enrollment_id IS NOT NULL AND status IN ('queued', 'sending')`.

**À vérifier dans le SQL généré** : aucun `DROP` ni `ALTER` sur une autre table que `email_messages` (et seulement : `campaign_id` nullable, 4 colonnes, 4 FK, 2 CHECK remplacés, 2 ajoutés, 2 index) ; `interactions_type_ck` **non touché** ; listes des CHECK régénérés = ancienne liste puis valeurs nouvelles en fin ; aucun paramètre lié vide ni `;` littéral dans un CHECK ; `[\r\n]` correctement échappé ; `num_nonnulls` présent tel quel ; chaque index partiel porte son `WHERE` ; `ON DELETE no action` sur la FK de `next_step_id`.

**Risque : 🟢 faible.** Quatre tables neuves vides. Sur `email_messages` (quelques centaines de lignes) : `DROP NOT NULL` et colonnes nullables (catalogue, verrou `ACCESS EXCLUSIVE` bref) ; validation des FK et des CHECK par un parcours de la table (toutes les lignes existantes ont `campaign_id` non nul, aucun `sequence_id`, `kind` ∈ `campaign`/`test` : les nouveaux CHECK sont vrais) ; deux index sur une petite table. Aucune donnée modifiée ni supprimée. **Ordre impératif** : migration avant le code ; l'ancien code fonctionne sur le nouveau schéma (aucun message de Séquence tant qu'aucune Séquence n'est active). **Point d'attention** : `campaign_id` devient nullable dans les types Drizzle, `tsc` doit être vert avant la génération.

**Retour arrière** (`drizzle/rollbacks/sequences_emails.sql`, écrit au moment de la migration, ordre inverse). **Sans perte seulement si aucun message de Séquence n'existe** : contrôler d'abord `SELECT count(*) FROM email_messages WHERE sequence_id IS NOT NULL OR campaign_id IS NULL OR kind = 'sequence' OR skip_reason IN ('too_late', 'step_removed')` = 0. Sinon : **pas de retour arrière par un agent** (le hook bloque toute suppression de lignes en shell, et ces lignes sont l'historique d'envoi) ; exporter (`pg_dump` des tables `email_sequence*` et `email_messages`), puis décision humaine.
1. `DROP INDEX IF EXISTS email_messages_workspace_enrollment_pending_idx, email_messages_workspace_sequence_step_status_idx;`
2. `ALTER TABLE email_messages DROP CONSTRAINT IF EXISTS email_messages_sequence_shape_ck, DROP CONSTRAINT IF EXISTS email_messages_parent_ck, DROP CONSTRAINT IF EXISTS email_messages_enrollment_fk, DROP CONSTRAINT IF EXISTS email_messages_sequence_step_version_fk, DROP CONSTRAINT IF EXISTS email_messages_sequence_step_fk, DROP CONSTRAINT IF EXISTS email_messages_sequence_fk;`
3. Rétablir `email_messages_kind_ck` (`'campaign', 'test'`) et `email_messages_skip_reason_ck` (les 5 valeurs d'origine).
4. `ALTER TABLE email_messages DROP COLUMN IF EXISTS enrollment_id, DROP COLUMN IF EXISTS sequence_step_version_id, DROP COLUMN IF EXISTS sequence_step_id, DROP COLUMN IF EXISTS sequence_id;`
5. `ALTER TABLE email_messages ALTER COLUMN campaign_id SET NOT NULL;`
6. `DROP TABLE IF EXISTS email_sequence_enrollments, email_sequence_step_versions, email_sequence_steps, email_sequences;` (**perd les Séquences, leurs e-mails, versions et inscriptions** : exporter avant si une Séquence existe).
Puis retirer l'entrée `0007` de `drizzle/meta/_journal.json`, son snapshot et sa ligne de `drizzle.__drizzle_migrations`. Les Activités `sequence_entered`, `sequence_exited` et `email_sent` de Séquence éventuelles **restent** (le CHECK les autorise depuis `0005`). Le retour arrière du **code** est distinct.

**Vérifications après migration** :
- Lecture seule (`psql`) : `\d` des quatre tables neuves et de `email_messages` (colonnes, FK, CHECK, index) ; `count(*)` de `email_messages` et `interactions` inchangés ; `SELECT count(*) FROM email_messages WHERE campaign_id IS NULL` = 0 ; quatre tables neuves vides.
- En transaction annulée (`BEGIN … ROLLBACK`, insertions seulement) : message sans parent refusé ; message à deux parents refusé ; message `kind = 'sequence'` sans inscription refusé ; `kind = 'foo'` refusé ; `skip_reason = 'too_late'` sur un `skipped` accepté ; Séquence `active` sans déclencheur refusée ; déclencheur `tag_added` avec un quiz refusé ; `send_hour = 3` refusé ; deux inscriptions identiques (workspace, Séquence, contact) refusées ; inscription `exited` sans motif refusée ; inscription d'un contact d'un autre workspace refusée (FK composite) ; deux versions de même révision refusées.
- Contrôles impliquant une suppression (Séquence avec inscriptions, workspace, contact inscrit) : **en Vitest** (§13.7), le hook `pre-tool-call.sh` bloquant ces commandes en shell.
- `npx tsc --noEmit`, `npm run test`, puis `npm run test:e2e` (jamais simultanément).

### 13.10 Points à valider par l'utilisateur

Les 6 points de la fin de l'ADR 009 : rythme et heure d'envoi ; retard de plus de 7 jours ; priorité des Séquences dans le plafond ; modification d'une Séquence active ; totaux de la vue d'ensemble ; avertissement non bloquant sur le texte de consentement du quiz.
