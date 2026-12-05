# ADR 009 — Séquences automatisées : modèle, déclencheurs, horloge et exécution

**Statut** : **Accepté** le 2026-12-03 (conception de l'agent `architect` du même jour ; les 6 points de fin de document validés par l'utilisateur, recommandations retenues). Migration `0007_sequences_emails` à générer via `/migrate-db`.
**Date** : 2026-12-03
**Complète** : ADR 008 (file `email_messages`, plafond `email_usage`, exécuteur `dispatchEmails`, éligibilité, désinscription, webhooks, rendu, Modèles §18-§19). Ne modifie aucune décision antérieure ; relâche `email_messages.campaign_id NOT NULL` comme l'ADR 008 §5 et §6 l'annonçaient.
**Spécification** : `docs/phases/phase-3-prd.md` §7 (règles, cas limites, critères : font foi) ; `docs/phases/phase-3-spec-technique.md` §13 (schéma exact, services, écrans, tests, migration `0007_sequences_emails`).

## Contexte

Le lot 3 doit envoyer automatiquement une suite d'e-mails espacés à chaque contact qui reçoit une Étiquette ou termine un quiz, **dans le respect du consentement revérifié à chaque e-mail**, sans double envoi, sans rafale après une pause, en partageant le plafond quotidien (500) avec les Campagnes, sur Vercel Hobby (pas de cron fréquent : `after()` + GitHub Action toutes les 15 minutes). Volume visé : quelques centaines d'e-mails par jour. Le PRD exclut les conditions, actions et sorties sur événement : **pas de moteur générique de workflows**.

Existant relevé :
- `email_messages` est à la fois destinataire, message et file ; `campaign_id NOT NULL` ; `dedupe_key` unique par workspace (le commentaire du schéma prévoit déjà `sequence:<…>:<contact>`). L'exécuteur (`src/server/services/email-dispatch.ts`) joint `email_campaigns` avec `c.status = 'sending'` dans trois requêtes (`workspacesWithDueMessages`, `claimBatch`, `processOneBatch`) et lit le contenu par `loadCampaigns`.
- Trois chemins créent une liaison `contact_tags` (tous avec Activité `tag_added` seulement si la liaison est nouvelle) : `addTagToContact` (`src/server/services/contacts.ts`), `bulkAddTag` (`src/server/services/contact-bulk.ts`, une instruction `INSERT … SELECT`, jusqu'à 10 000 contacts) et `writeCaptureInTx` (`src/server/services/public-quiz.ts`, Étiquette du profil puis Activité `quiz_completed`). L'import et `POST /api/contacts` ne posent aucune Étiquette.
- `withdrawConsentInTx` (`consent.ts`) annule les messages `queued` du contact ; le webhook pose `unreachable_at` sur rebond définitif ; `deleteTag` et `deleteQuiz` suppriment en cascade.
- `sequence_entered` et `sequence_exited` sont déjà dans le CHECK `interactions_type_ck` (migration `0005`) : **aucune migration du CHECK des Activités**.

## Décision

### 1. Modèle de données (quatre tables neuves, colonnes additives sur `email_messages`)

| Table | Rôle |
|---|---|
| `email_sequences` | La Séquence : nom, statut (`draft`, `active`, `paused`), motif de pause (`manual`, `trigger_deleted`), déclencheur (`trigger_type` ∈ `tag_added`, `quiz_completed` ; `trigger_tag_id` ou `trigger_quiz_id`), heure d'envoi de Paris (`send_hour`, 6 à 21, défaut 9), dates d'activation et de pause |
| `email_sequence_steps` | Les e-mails ordonnés (`position`), chacun avec son délai (`delay_days`, 0 à 365) et son contenu **au même format que la Campagne** (objet, texte d'aperçu, `content` validé par `emailContentSchema`), un compteur `revision` incrémenté à chaque modification du contenu, `deleted_at` (suppression douce dès que la Séquence a été activée une fois) |
| `email_sequence_step_versions` | Instantané **immuable** du contenu réellement envoyé (`step_id`, `revision`, objet, aperçu, contenu), créé à la première réclamation d'un message de cette révision ; unique (`workspace_id`, `step_id`, `revision`) |
| `email_sequence_enrollments` | L'inscription d'un contact : statut (`active`, `completed`, `exited`), motif de sortie, **e-mail suivant** (`next_step_id`), point de départ du délai (`anchor_at`) et **prochaine échéance** (`next_due_at`), dates. **Unique (`workspace_id`, `sequence_id`, `contact_id`)** : une seule inscription par contact et par Séquence, garantie par la base |

**`email_messages`** : `campaign_id` devient nullable ; quatre colonnes nullables `sequence_id`, `sequence_step_id`, `sequence_step_version_id`, `enrollment_id` (clés composites `(workspace_id, …)` en `cascade`) ; `kind` gagne `sequence` ; `skip_reason` gagne `too_late` et `step_removed` ; CHECK **« exactement un parent »** : `num_nonnulls(campaign_id, sequence_id) = 1` (un e-mail de test d'une Séquence a le parent `sequence_id`, sans inscription) et `kind = 'campaign' ⇒ campaign_id` ; CHECK de forme : `kind = 'sequence' ⇔ enrollment_id` présent, Séquence ⇔ e-mail de Séquence, version présente dès que le message est réclamé (`sending` et au-delà). Clé d'idempotence métier : `dedupe_key = 'sequence:<inscription>:<e-mail>'` (unique par workspace : **un même e-mail de Séquence ne part jamais deux fois au même inscrit**). La table reste **la** file : les envois de Séquence suivent exactement le chemin des Campagnes (lots, réessais, reprise, plafond, webhooks, statistiques).

**Pas de clé étrangère sur `trigger_tag_id` ni `trigger_quiz_id`** (même raison que `target_segment_id`, ADR 008 §5) : une cascade supprimerait la Séquence, `restrict` bloquerait la suppression de l'Étiquette, un `SET NULL` composite viderait `workspace_id`. La suppression de l'Étiquette ou du quiz **met la Séquence en pause dans la même transaction** (§6) ; l'existence est revérifiée dans le workspace à l'activation et à l'affichage (« Étiquette supprimée »).

**Vocabulaire** : dans l'interface, une Séquence contient des « e-mails » séparés par des « attentes » ; le mot **« étape » est interdit** (réservé à l'Étape du parcours commercial, PRD §7). Le code dit `step` (identifiant anglais interne).

### 2. Déclencheurs et inscription : même transaction que l'événement

- **Étiquette ajoutée** : chaque chemin qui crée une liaison `contact_tags` **nouvelle** appelle `enrollOnTagLinkedInTx(tx, workspaceId, tagId, contactIds)` dans **sa** transaction, juste après l'insertion (les trois chemins du Contexte ; `bulkAddTag` passe la liste renvoyée par son instruction). Une liaison déjà existante (`ON CONFLICT DO NOTHING`) n'inscrit personne.
- **Quiz terminé** : `writeCaptureInTx` appelle `enrollOnQuizCompletedInTx(tx, workspaceId, quizId, contactId)` après l'Activité `quiz_completed`. L'événement est **la capture** (sans adresse, pas de contact) : en mode « après le résultat », l'inscription a lieu à la capture différée. L'Étiquette du profil, posée juste avant, déclenche en plus les Séquences « Étiquette ajoutée » (deux Séquences distinctes peuvent donc inscrire le même contact : c'est la configuration de l'utilisateur, signalée à l'activation).
- **Une instruction ensembliste** : `INSERT INTO email_sequence_enrollments … SELECT` depuis les Séquences **`active`** du workspace dont le déclencheur correspond, avec leur premier e-mail non supprimé, `ON CONFLICT (workspace_id, sequence_id, contact_id) DO NOTHING RETURNING`, puis une Activité `sequence_entered` par ligne retournée (même transaction). 400 contacts étiquetés en masse = 400 inscriptions et 400 Activités en deux instructions ; l'étalement est fait par la file et le plafond.
- **Seulement après l'activation** : on n'inscrit que dans une Séquence `active` au moment de l'événement ; les contacts déjà étiquetés ne sont jamais inscrits (pas de rattrapage) ; pendant une pause, les événements sont **perdus** (PRD §7.1 « n'inscrit plus »).
- **Pas de contrôle d'éligibilité à l'entrée** : le PRD veut un contact « inscrit puis sorti » (motif traçable) et une éligibilité vérifiée **à chaque e-mail** ; un contact sans consentement le jour J peut consentir avant J+2.
- **Premier e-mail immédiat** : la Server Action ou la route publique qui a provoqué une inscription appelle `after(() => dispatchEmails({ workspaceId }))` (comme le lancement d'une Campagne) ; à défaut, la GitHub Action (≤ 15 min, sans garantie de ponctualité).

**Pourquoi la même transaction** : l'inscription est l'effet métier de l'événement (comme l'Activité `tag_added`) ; atomique, immédiate, sans table ni traitement supplémentaire, et le décompte « inscrits » est exact. **Risque accepté** : une erreur du code d'inscription annulerait l'ajout de l'Étiquette ou la capture du quiz ; il est réduit à une instruction SQL testée, et l'isolation est garantie par le filtre `workspace_id` et les clés composites. **Règle de revue** (checklist `qa`) : tout nouveau chemin qui crée une liaison `contact_tags` doit appeler `enrollOnTagLinkedInTx`.

### 3. Horloge : prochaine échéance calculée et stockée

- **Règle de délai** (fonction SQL unique `dueAtSql(anchor, delayDays, sendHour)`, `src/server/services/sequence-clock.ts`) : `delay_days = 0` ⇒ échéance = point de départ (« immédiatement ») ; sinon **jour de Paris du point de départ + `delay_days`, à `send_hour` heure de Paris** (`((anchor AT TIME ZONE 'Europe/Paris')::date + d + make_time(h, 0, 0)) AT TIME ZONE 'Europe/Paris'`). L'heure d'envoi est bornée à 6 h-21 h : elle n'est **jamais** dans le trou ou le doublon d'heure du changement d'heure (2 h-3 h), donc le calcul est sans ambiguïté. Une seule expression SQL : pas de jumeau TypeScript à garder en parité (l'interface affiche `next_due_at` lu en base).
- **Point de départ** (`anchor_at`) : l'inscription pour le premier e-mail, puis **le moment où l'e-mail précédent a été mis en file**. Les délais se lisent donc « Attendre 2 jours après l'e-mail précédent ».
- **Une seule échéance en cours par inscription** : l'inscription pointe vers son **e-mail suivant** et sa date. Un contact ne peut jamais avoir deux e-mails de la même Séquence en file : c'est ce qui rend la reprise **sans rafale** par construction.
- Délai ou heure modifiés (Séquence en brouillon ou en pause) : les `next_due_at` des inscriptions concernées sont **recalculés** dans la même transaction depuis leur `anchor_at` (aucun stockage de l'ancienne règle).

### 4. Exécution : un ordonnanceur avant l'exécuteur existant

`dispatchEmails` gagne une étape 0, **`advanceSequences({ workspaceId?, now, deadline })`** (`src/server/services/sequence-scheduler.ts`), exécutée après la reprise des lots bloqués et avant la réservation du plafond ; même route de cron, même `after()`, même horloge injectable.

Par lot de ≤ 200 inscriptions, **une transaction** sans appel réseau :
1. **Réclamation** : inscriptions `active` d'une Séquence `active`, `next_step_id` non nul, `next_due_at <= now`, **sans message de cette inscription encore `queued` ou `sending`** (garde d'ordre : l'e-mail suivant attend que le précédent soit parti ou abandonné), `ORDER BY next_due_at FOR UPDATE OF e SKIP LOCKED` : deux exécutions ne prennent jamais la même inscription.
2. **Éligibilité** (`exclusionReasonSql`, ADR 008 §3) : non éligible ⇒ inscription `exited` avec le motif (`unknown_consent`, `unsubscribed`, `unreachable`, `invalid_email`), Activité `sequence_exited`, **aucun message**.
3. **Retard** : `now − next_due_at > 7 jours` ⇒ message créé directement `skipped` / `too_late` (trace visible dans les statistiques de l'e-mail), aucun envoi.
4. Sinon **mise en file** : `INSERT INTO email_messages (kind 'sequence', parents, contact, dedupe_key, status 'queued', next_attempt_at = now) ON CONFLICT (workspace_id, dedupe_key) DO NOTHING`.
5. **Avancement** (cas 3 et 4) : e-mail suivant = premier e-mail non supprimé de `position` supérieure ; `anchor_at = now`, `next_due_at = dueAtSql(now, délai suivant, heure)` ; s'il n'y en a plus : `next_step_id = NULL`, `next_due_at = NULL` (inscription « en fin de parcours »).
6. **Fin** (en fin d'exécution, comme `completeFinishedCampaigns`) : inscriptions actives sans e-mail suivant et sans message `queued` / `sending` ⇒ `completed`, Activité `sequence_exited` motif `completed`. La fin est donc tracée **après** le dernier envoi sur la fiche.

**Dans l'exécuteur existant** (`email-dispatch.ts`) :
- Les trois requêtes de file joignent `email_campaigns` **et** `email_sequences` en jointure externe : un message est dû si sa Campagne est `sending` **ou** sa Séquence `active` (**pause = plus aucun envoi**, les messages déjà en file attendent).
- **Contenu figé à la première réclamation** : `claimBatch` crée au besoin la version de la révision courante de l'e-mail (`INSERT … ON CONFLICT (workspace_id, step_id, revision) DO NOTHING`) et l'inscrit sur le message (`coalesce`, jamais remplacée) ; les réessais du même lot renvoient **exactement** le même contenu (sinon Resend répond 409 pour conflit d'idempotence, ADR 008 §10.8). Rendu par `renderCampaignEmail` (même mise en page, pied de page légal, jeton de désinscription par message) avec le Profil de marque **courant** (`loadBrandSnapshot`).
- **Relecture d'éligibilité** à la réclamation (inchangée) : un message de Séquence `skipped` fait aussi **sortir l'inscription** (même transaction, Activité `sequence_exited`).
- **Retard à la réclamation** : message de Séquence créé il y a plus de 7 jours (pause, plafond saturé) ⇒ `skipped` / `too_late`, emplacement rendu, inscription **re-cadencée** (`next_due_at` de l'e-mail suivant recalculé depuis maintenant) pour éviter une cascade d'abandons.
- **Activité `email_sent`** : `content` = objet de la version envoyée ; `metadata` = `sequenceId`, `stepId`, `stepVersionId`, `enrollmentId`, `messageId`, `transport`, `campaignId: null`.
- **Échec définitif** d'un e-mail (adresse refusée, 3 tentatives) : l'inscription continue avec l'e-mail suivant (l'échec reste visible dans les statistiques) ; un rebond définitif, lui, la fait sortir (§5).

### 5. Plafond, priorité, idempotence et reprise

- **Plafond partagé** : les messages de Séquence passent par la même réservation `email_usage` (jour et mois de Paris), aucune règle nouvelle. Au-delà, ils restent `queued` et partent le lendemain ; la garde d'ordre (§4.1) décale d'autant l'e-mail suivant (l'espacement peut se raccourcir d'un jour en cas de plafond saturé : accepté).
- **Priorité (point 3)** : dans un workspace, la réclamation sert d'abord les messages de Séquence (`ORDER BY (m.sequence_id IS NULL), coalesce(c.launched_at, m.created_at), …`) : un e-mail de bienvenue attendu ne doit pas glisser de plusieurs jours derrière une newsletter de 4 000 destinataires (et finir abandonné au-delà de 7 jours).
- **Idempotence** : unicité de l'inscription (contact × Séquence) ; unicité du message (`dedupe_key` inscription × e-mail) ; `SKIP LOCKED` dans l'ordonnanceur et l'exécuteur ; clé Resend `batch:<lot>` inchangée. Une exécution interrompue entre deux transactions est **rejouable** : l'ordonnanceur retrouve l'inscription non avancée (transaction annulée), l'exécuteur reprend les lots bloqués avec la même clé.
- **Pause et réactivation sans rafale** : la pause ne décale aucune date ; à la réactivation, chaque inscription en retard reçoit **au plus son e-mail suivant** (un seul en file à la fois), les retards de plus de 7 jours sont abandonnés et tracés, la suite est re-cadencée depuis la reprise. Le plafond lisse le reste.

### 6. Sorties

| Événement | Où | Effet sur l'inscription |
|---|---|---|
| Désinscription (lien, un clic, plainte) | `withdrawConsentInTx` (même transaction ; l'ADR 008 §11 l'annonçait) | toutes les inscriptions `active` du contact ⇒ `exited` / `unsubscribed`, une Activité `sequence_exited` chacune ; ses messages en file étaient déjà annulés |
| Rebond définitif | webhook, branche `bounced` permanent, quand `unreachable_at` vient d'être posé | `exited` / `unreachable` |
| Consentement inconnu, adresse invalide (et tout autre non-éligible) | ordonnanceur ou réclamation (§4) | `exited` avec le motif, au moment de l'e-mail |
| Suppression du contact | cascade de la clé composite | inscription et messages supprimés (droit à l'effacement ; aucune Activité possible : le fil disparaît aussi) |
| Fin de la suite | fin d'exécution (§4.6) | `completed`, Activité `sequence_exited` motif `completed` |
| Étiquette ou quiz déclencheur supprimé | `deleteTag` / `deleteQuiz`, même transaction, avant la suppression | **Séquence** `paused` / `trigger_deleted` (pas les inscriptions) : rien n'est envoyé ni inscrit ; signalée dans la liste et sur la page ; réactivation impossible tant qu'un nouveau déclencheur n'est pas choisi. La confirmation de suppression annonce « N Séquences seront mises en pause » |

Retirer l'Étiquette d'un contact **ne le fait pas sortir** (PRD : pas de sortie sur événement au MVP) et ne permet pas de le réinscrire (unicité).

### 7. Modifier une Séquence déjà activée (versions)

- **Plus petit lot (3.1a)** : une Séquence `active` n'est **pas modifiable** (sauf son nom) ; on la **met en pause**, on modifie, on la **réactive** (les contrôles d'activation s'appliquent de nouveau). La modification « en direct » d'une Séquence active est reportée au sous-lot 3.1b et réservée à l'admin (point 4).
- **Contenu modifié** : `revision + 1` ; les e-mails **non encore réclamés** partent avec la nouvelle révision ; un e-mail déjà envoyé garde sa version (table `email_sequence_step_versions`) : l'historique reste lisible (objet sur la fiche, contenu rendu à la demande depuis la version).
- **E-mail supprimé** : suppression **douce** (`deleted_at`) dès que la Séquence a été activée une fois (les messages et statistiques passés y restent rattachés) ; les inscriptions qui l'attendaient passent à l'e-mail suivant (échéance recalculée depuis leur `anchor_at`) ; un message de cet e-mail encore en file est annulé (`cancelled` / `step_removed`). « Supprimer un e-mail déjà programmé ne l'envoie pas. » Suppression définitive seulement dans une Séquence jamais activée.
- **E-mail ajouté** : il s'applique aux inscrits **qui n'ont pas encore atteint sa place** (inscriptions qui pointaient vers l'e-mail qui le suit, ou en fin de parcours s'il est ajouté à la fin) ; jamais aux inscriptions terminées.
- **Réordonner** : seulement dans une Séquence jamais activée (aucun inscrit).
- **Déclencheur et heure d'envoi** : modifiables en brouillon ou en pause ; les inscrits gardent leur parcours.

### 8. Activation et contrôles bloquants

`activationIssues(sequence, steps, settings)` (fonction pure, partagée par le serveur qui arbitre et par l'interface qui affiche, comme `launchIssues` / `draftIssues`) :
- **bloquants** : nom ; déclencheur choisi **et existant dans le workspace** (Étiquette ou quiz) ; au moins un e-mail ; pour **chaque** e-mail non supprimé : objet non vide, seule variable `{{prenom}}`, au moins un bloc, contenu valide (liens `http(s)`), **aucun emplacement ni lien à remplacer** (`placeholderIssues`, ADR 008 §19 : « à appliquer à l'activation ») ; Expéditeur complet ; domaine configuré hors mode simulé ; 50 Séquences et 20 e-mails au plus ;
- **avertissements non bloquants** : texte de consentement des quiz non confirmé (`quiz_consent_reviewed_at` nul ou postérieur à la version publiée : les répondantes resteront « consentement inconnu » et sortiront au premier e-mail, point 6) ; quiz déclencheur non publié ; une autre Séquence active a le même déclencheur ; message rappelant que **seuls les événements à venir** inscrivent.

L'activation est une transaction : verrou de la Séquence, contrôles, `status = 'active'`, `activated_at`, `first_activated_at` (si nul), `activated_by` ; `UPDATE … WHERE status IN ('draft', 'paused')` (une double activation est refusée).

### 9. Rôles

`can()` existant, **aucune action nouvelle** : consulter = `read` (trois rôles) ; créer, rédiger, modifier une Séquence en brouillon ou en pause, e-mail de test d'un e-mail de Séquence = `write` (admin, éditeur) ; **activer, mettre en pause, réactiver = `send`** (admin : c'est ce qui déclenche des envois réels, comme lancer une Campagne) ; supprimer = `delete` (admin). La lecture seule ne fait rien, même pas de test.

### 10. Activités

| Type | `content` | `metadata` (aucune adresse ni nom de contact) |
|---|---|---|
| `sequence_entered` | nom de la Séquence | `sequenceId`, `enrollmentId`, `trigger` (`tag_added` / `quiz_completed`), `tagId`/`tagName` ou `quizId`/`quizTitle` |
| `sequence_exited` | nom de la Séquence | `sequenceId`, `enrollmentId`, `reason` (`completed`, `unsubscribed`, `unreachable`, `unknown_consent`, `invalid_email`) |
| `email_sent` | objet de la version envoyée | `sequenceId`, `stepId`, `stepVersionId`, `enrollmentId`, `messageId`, `transport`, `campaignId: null` |
| `email_bounced`, `email_clicked`, `email_unsubscribed` | inchangés | gagnent `sequenceId` et `stepId` quand le message vient d'une Séquence |

`createdBy = null` (système), y compris quand l'Étiquette a été posée par un utilisateur. Une Activité `email_clicked` par contact et **par e-mail de Séquence** (un message par inscription et par e-mail : la règle « premier clic du message » existante suffit). Aucune Activité pour un e-mail abandonné (`too_late`) : la trace est le message.

### 11. Statistiques (réutilisation de 3.4)

Mêmes définitions que les Campagnes : `email-stats.ts` est factorisé (`countedMessage(kind)` et l'expression d'agrégats partagée), groupé par `sequence_step_id` pour la page d'une Séquence (envoyés, délivrés, clics uniques et totaux, désinscriptions, rebonds, plaintes, taux sur les délivrés, « — » si dénominateur nul ; plus « abandonnés » `too_late`). Inscriptions : en cours, terminées, sorties par motif. **La vue d'ensemble garde des totaux = somme des Campagnes** (critère PRD §6.3) ; les Séquences ont leur panneau « Séquences actives » (point 5).

### 12. Isolation et sécurité

`workspace_id` sur les quatre tables ; clés composites `(workspace_id, …)` vers Séquence, e-mail, version, inscription, contact : **la base refuse** une inscription ou un message qui mélangerait deux workspaces. L'inscription ne lit les Séquences que du workspace de l'événement (contexte serveur pour les actions, workspace du quiz résolu par le serveur pour la route publique, jamais une donnée du navigateur). Tout identifiant reçu (`sequenceId`, `stepId`) est relu dans le workspace (`NOT_FOUND` sinon, même réponse). Contenu : mêmes schémas Zod, aucune HTML, liens `http(s)`. Journaux : identifiants et compteurs seulement (`email.sequence.*`).

## Alternatives écartées

- **Moteur générique de workflows** (nœuds, conditions, actions) : hors MVP (PRD §7.1) ; un tableau ordonné d'e-mails avec délais couvre le besoin, les conditions viendront par colonnes ou tables additives.
- **File d'événements (« outbox ») traitée par le cron** : une table et un traitement de plus, un premier e-mail en retard de 15 minutes, un décompte d'inscrits faux entre-temps ; l'atomicité de la même transaction est plus simple.
- **Créer tous les messages de la suite dès l'inscription** (chacun à sa date) : après une pause, plusieurs e-mails d'un même contact deviennent dus ensemble (rafale), une modification de délai doit décaler N messages, et la sortie doit annuler N messages ; une échéance unique par inscription évite les trois.
- **Avancer l'inscription seulement quand le message est parti** (crochets sur `sent`, `failed`, `skipped`, `cancelled`) : quatre points d'accroche dans l'exécuteur ; la garde « aucun message en file pour cette inscription » donne l'ordre sans les toucher.
- **Délais en heures ou ancrés sur la date d'inscription** : le PRD parle de jours à heure fixe ; des délais relatifs à l'e-mail précédent restent justes après une pause ou un plafond.
- **Rendre le contenu courant à chaque tentative** (sans versions) : un contenu modifié entre deux tentatives d'un même lot provoque un conflit d'idempotence chez Resend, et l'e-mail envoyé n'est plus relisible. **Copier le contenu dans chaque message** : volumineux ; une version par révision réellement envoyée suffit.
- **Clés étrangères sur le déclencheur** : voir §1.
- **Une table d'historique d'inscriptions** : le fil d'Activités et la ligne d'inscription suffisent.

## Conséquences

- **Une migration** (`0007_sequences_emails`) : 4 tables neuves vides ; sur `email_messages`, `campaign_id` nullable, 4 colonnes nullables, 4 clés composites, 2 CHECK remplacés (`kind`, `skip_reason`), 2 CHECK ajoutés, 2 index partiels. Aucune donnée modifiée. À passer par `/migrate-db` après validation (spec §13.9).
- `email_messages.campaign_id` devient `string | null` en TypeScript : l'exécuteur, les statistiques, le webhook, la désinscription et la page d'une Campagne doivent traiter le cas nul (vérifié par `tsc` ; le code et le schéma partent ensemble, la migration d'abord).
- Trois services existants gagnent un appel d'inscription (Étiquette ×3, quiz ×1), trois une sortie (désinscription, rebond, réclamation), deux une mise en pause (suppression d'Étiquette, de quiz). Les tests existants de ces chemins doivent rester verts.
- Sur Vercel Hobby, la précision est d'environ 15 minutes (GitHub Action) hors premier e-mail immédiat (`after()`) ; un e-mail prévu à 9 h part entre 9 h et 9 h 30 environ.
- La porte du texte de consentement du quiz (ADR 008 §3) s'applique : tant qu'elle n'est pas levée, une Séquence déclenchée par un quiz inscrit puis fait sortir chaque répondante (« consentement inconnu »).

## Points à faire valider (recommandation entre parenthèses)

1. **Rythme** : délais en jours entiers comptés depuis l'e-mail précédent, envoi à une heure fixe par Séquence (9 h par défaut, réglable de 6 h à 21 h, heure de Paris), premier e-mail possible « immédiatement » (oui).
2. **Retard de plus de 7 jours** (après une pause ou un plafond saturé) : l'e-mail en retard est sauté et tracé, et la personne continue avec le suivant, espacé normalement à partir de la reprise (oui, plutôt que la faire sortir de la Séquence).
3. **Priorité dans le plafond du jour** : les e-mails de Séquence partent avant ceux d'une Campagne en cours d'envoi (oui).
4. **Modifier une Séquence active** : au premier lot, il faut la mettre en pause (admin), la modifier (admin ou éditeur), puis la réactiver (admin) ; la modification « en direct » viendra plus tard, réservée à l'admin (oui).
5. **Vue d'ensemble des e-mails** : les totaux restent ceux des Campagnes ; les Séquences ont leur propre panneau et leurs propres statistiques (oui).
6. **Texte de consentement du quiz pas encore confirmé** : l'activation d'une Séquence l'affiche en avertissement sans la bloquer (oui).

## Amendement du 2026-12-05 (hébergement Coolify, ADR 010)

Les mentions « Vercel Hobby », « GitHub Action toutes les 15 minutes » (Contexte, §2, Conséquences) sont remplacées par la **tâche planifiée Coolify** de l'ADR 010 §5 (même route, même `CRON_SECRET`, toutes les 5 minutes sous réserve de validation). La règle de l'horloge (§3) et l'ordonnanceur (§4) sont inchangés ; seule la précision change : un e-mail prévu à 9 h part entre 9 h et 9 h 05 environ (hors plafond atteint), le premier e-mail « immédiat » partant toujours par `after()`.
