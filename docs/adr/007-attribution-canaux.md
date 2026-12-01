# ADR 007 — Attribution : canal d'arrivée calculé, premier contact figé sur le contact

**Statut** : Acceptée (validée par l'utilisateur le 2026-11-30 : « oui » sur les 3 points ; migration `0004_attribution_canaux` appliquée)
techniques de cet ADR, et surtout les 3 points de la fin, restent à valider avant la migration)
**Date** : 2026-11-30
**Complète** : ADR 004 (module Quiz, collecte du trafic), ADR 005 (Activité `quiz_completed`, capture). Ne modifie aucune décision antérieure.
**Spécification** : `docs/phases/phase-2-prd.md` §3 (règles et critères, qui font foi) ; `docs/phases/phase-2-spec-technique.md` §9 ter et §11.

## Contexte

Depuis 2.1, les visites (`quiz_visits`) et les participations (`quiz_submissions`) portent `utm_source`, `utm_medium`,
`utm_campaign`, `utm_term`, `utm_content`, `referrer_host` (et `heard_from` pour les participations capturées), en valeurs
brutes. L'Activité `quiz_completed` les recopie dans son `metadata`. Rien ne les relie à un **canal lisible** (Facebook,
WhatsApp…), ni au **contact** sous une forme filtrable. L'épic 2.5 doit répondre à « d'où viennent mes contacts, et lesquels
deviennent clients ? » sans nouveau chemin d'écriture dans le CRM, sans donnée personnelle ajoutée et sans cookie.

Contraintes : `workspace_id` partout ; un seul chemin d'écriture vers `contacts` (`upsertContactInTx`) ; `POST /api/contacts`
inchangé ; un contact existant n'est jamais écrasé ; les valeurs énumérées sont en `text` + CHECK généré depuis `src/db/constants.ts`.

## Décision

### 1. `resolveChannel` : fonction pure, `src/lib/channel.ts`

```ts
type ChannelInput = {
  utmSource?: string | null;
  utmMedium?: string | null;
  referrerHost?: string | null; // hôte seulement (déjà borné par la collecte)
  heardFrom?: string | null;    // « Comment nous avez-vous connu ? » (texte du choix)
  ownHosts?: readonly string[]; // hôtes de la plateforme, ignorés comme référents (injectés, la fonction reste pure)
};
type ChannelBasis = "utm_source" | "utm_medium" | "unknown_source" | "referrer" | "unknown_referrer" | "heard_from" | "direct";
type ChannelResolution = { channel: AcquisitionChannel; basis: ChannelBasis; isDeclared: boolean };

resolveChannel(input: ChannelInput): ChannelResolution        // règle complète, « connu par » compris
resolveObservedChannel(input: Omit<ChannelInput, "heardFrom">): ChannelResolution // sans déclaration (jamais isDeclared)
normalizeToken(value: string | null | undefined): string       // minuscules, NFD sans diacritiques, trim, espaces repliés, « _ » et « + » en espace
normalizeCampaign(value: string | null | undefined): string | null // minuscules, sans accents, espaces et séparateurs -> « - », 100 caractères, vide -> null
```

`AcquisitionChannel` (`src/db/constants.ts`, `ACQUISITION_CHANNELS`) : `facebook, instagram, whatsapp, email, linkedin,
youtube, tiktok, search, referral, website, other, direct`. Libellés français dans `src/lib/labels.ts`
(`CHANNEL_LABELS` : Facebook, Instagram, WhatsApp, E-mail, LinkedIn, YouTube, TikTok, Recherche, Recommandation, Site web,
Autre, Lien direct) ; « Non attribué » n'est **pas** un canal, c'est l'absence de canal (voir §2).

**Ordre de priorité (le premier qui s'applique gagne)** :
1. `utm_source` normalisé reconnu (table d'alias, exacte) : ce canal, base `utm_source`.
2. `utm_source` présent mais inconnu : si `utm_medium` normalisé est reconnu : ce canal (base `utm_medium`) ; sinon `other` (base `unknown_source`).
3. **Précision de l'architecte** : sans `utm_source` mais avec un `utm_medium` reconnu (ex. `?utm_medium=email`) : ce canal (base `utm_medium`) ; un medium non reconnu seul est ignoré (on passe à la règle 4).
4. Référent (`referrerHost` normalisé, `www.` retiré, hôtes de `ownHosts` ignorés) reconnu : ce canal (base `referrer`) ; hôte inconnu : `website` (base `unknown_referrer`).
5. `heardFrom` reconnu (`resolveChannel` seulement) : ce canal, **`isDeclared: true`** (base `heard_from`).
6. Sinon `direct` (base `direct`).

**Table d'alias** (constante dans `src/lib/channel.ts`, testée ; jetons comparés après `normalizeToken`) :

| Canal | Jetons (source, medium, déclaration) | Hôtes (référent ; égalité ou sous-domaine) |
|---|---|---|
| `facebook` | `facebook`, `fb`, `face`, `facebook.com`, `fb.com` | `facebook.com`, `fb.com`, `fb.me`, `l.facebook.com`, `lm.facebook.com`, `m.facebook.com` |
| `instagram` | `instagram`, `ig`, `insta`, `instagram.com` | `instagram.com`, `l.instagram.com` |
| `whatsapp` | `whatsapp`, `wa`, `whats app`, `whatsapp.com` | `whatsapp.com`, `wa.me`, `api.whatsapp.com` |
| `email` | `email`, `e-mail`, `mail`, `courriel`, `newsletter`, `emailing`, `mailing` | `mail.google.com`, `outlook.live.com`, `outlook.office.com`, `mail.yahoo.com` |
| `linkedin` | `linkedin`, `lnkd.in`, `linkedin.com` | `linkedin.com`, `lnkd.in` |
| `youtube` | `youtube`, `yt`, `youtu.be`, `youtube.com` | `youtube.com`, `youtu.be` |
| `tiktok` | `tiktok`, `tik tok`, `tiktok.com` | `tiktok.com`, `vm.tiktok.com` |
| `search` | `google`, `bing`, `duckduckgo`, `qwant`, `ecosia`, `yahoo`, `search`, `seo`, `organic`, `recherche` | `google.<tld>` (motif), `bing.com`, `duckduckgo.com`, `qwant.com`, `ecosia.org`, `search.yahoo.com` |
| `referral` | `recommandation`, `bouche a oreille`, `parrainage`, `referral`, `ami`, `amis`, `collegue` | (aucun hôte) |

`website`, `other` et `direct` n'ont pas de jeton : ce sont des résultats par défaut. Le **medium** n'est reconnu que pour
`email` (`email`, `e-mail`, `mail`, `newsletter`) et `search` (`organic`, `seo`, `search`) : `social`, `cpc`, `video`… sont
ambigus et ne désignent aucun canal.
`heardFrom` (texte libre du coach) : reconnu par égalité de jeton, sinon par **mot entier** (« Sur Facebook » -> `facebook`) ;
si les mots reconnus désignent **plusieurs** canaux, ou aucun, il n'est pas reconnu (« Autre » inclus) : règle 6.
**Canal observé vs déclaré** : `isDeclared` n'est vrai que pour la règle 5 ; ce drapeau suit le canal partout où il est stocké ou affiché.

### 2. Stockage du premier contact : trois colonnes sur `contacts`

`acquisition_channel text NULL`, `acquisition_campaign text NULL`, `is_acquisition_declared boolean NOT NULL DEFAULT false`
(`src/db/schema/contacts.ts`, déjà ajoutées au schéma Drizzle, **migration non générée**).
- **NULL = « Non attribué »** (import, saisie manuelle, API, reprise sans passage). Aucune valeur sentinelle stockée : le
  filtre et le tableau traduisent `NULL` en « Non attribué » (comme `tag=none`).
- **CHECK** `contacts_acquisition_channel_ck` (valeur NULL ou dans `ACQUISITION_CHANNELS`) plutôt qu'un texte contrôlé par
  Zod seul : même convention que `contacts_type_ck`, défense en profondeur (les tests et scripts écrivent hors Zod) et liste
  *fermée* par décision. Compromis : ajouter un canal = une migration légère (remplacer le CHECK, table de quelques milliers de lignes).
  La lecture reste défensive : une valeur inconnue s'affiche « Autre » (PRD §3.5).
- **CHECK** `contacts_acquisition_detail_ck` : campagne et drapeau « déclaré » exigent un canal ; campagne de 1 à 100 caractères.
- **Index** `contacts_workspace_channel_created_at_idx (workspace_id, acquisition_channel, created_at)` : sert le filtre « Canal »
  (préfixe `workspace_id, acquisition_channel`, y compris `IS NULL`) et le décompte « nouveaux contacts par canal » d'une période.
- `acquisition_campaign` = `utm_campaign` normalisé (`normalizeCampaign`), pour que le regroupement par campagne (lot 2) soit identique côté contact et côté passage.
- Pas de table dédiée (`contact_attributions`) : un seul premier contact par contact, aucune jointure, filtre direct. Le dernier
  contact et le multi-touch (hors périmètre) se liront dans les Activités ; une table de points de contact pourra être ajoutée
  plus tard sans toucher à ces colonnes.
- Pas de colonne « canal » sur `quiz_visits` / `quiz_submissions` : voir §5.

### 3. Écriture : seulement à la création, jamais d'écrasement

`upsertContactInTx(tx, ctx, data, origin, acquisition?)` gagne un **cinquième paramètre optionnel**
`acquisition?: { channel: AcquisitionChannel; campaign: string | null; isDeclared: boolean }`.
- Il n'est lu que dans la branche `insert … onConflictDoNothing … returning` (contact **créé**). `enrichContactInTx` ne le
  touche **jamais** : un contact existant, même sans canal, le garde tel quel ; en cas de course (créé en parallèle), le premier gagne.
- Il n'est **pas** dans `ContactApiData` ni dans `origin` (qui est recopié dans `contact_created.metadata`) : `POST /api/contacts`
  et l'import ne peuvent pas le fournir (aucun canal usurpable par un appelant externe) ; leurs contacts restent « Non attribué ».
  Les futurs modules de capture le passeront côté serveur, comme le quiz.
- `public-quiz.ts` (`captureContact`) calcule **une fois** `resolveChannel({ utmSource, utmMedium, referrerHost, heardFrom, ownHosts })`
  à partir de la participation (ou de l'événement de secours déjà utilisé) **avant** l'upsert, puis : passe `acquisition` à
  l'upsert (utile seulement à la création) et ajoute au `metadata` de `quiz_completed` : `channel` (code), `channelDeclared`
  (booléen), `campaign` (normalisée ou `null`). Aucun nouveau type d'Activité, `interactions_type_ck` inchangé.
  Le canal d'un contact qui **repasse** est donc écrit dans son fil (daté) sans modifier sa fiche.
- `ownHosts` : hôte de `BETTER_AUTH_URL`, lu par un petit service serveur (variable déjà existante, aucune nouvelle).
- Lecture défensive : une Activité `quiz_completed` sans `channel` (écrite avant 2.5) est résolue à l'affichage depuis son
  `metadata` (`utm`, `referrerHost`, `heardFrom`) ; aucune Activité n'est réécrite.

### 4. Reprise des contacts déjà capturés : script TypeScript idempotent, hors du SQL de migration

`scripts/backfill-acquisition-channel.ts` (à créer par l'agent `backend`, lancé **après** la migration, via `/migrate-db`
comme étape de données avec option `--dry-run`) plutôt qu'un `UPDATE` dans le fichier SQL :
- la règle de canal (alias, accents, priorité) existe **une seule fois**, en TypeScript ; la recopier en SQL créerait deux sources de vérité qui divergeraient au premier alias modifié ;
- la migration SQL reste purement additive et réversible ; le script se relance sans risque.

Algorithme (par lots de 500 contacts, clés triées, une transaction par lot, `workspace_id` toujours dans les conditions) :
1. Candidats : contacts avec `acquisition_channel IS NULL` **et** une Activité `contact_created` dont `metadata->>'origin' = 'quiz'` (contact **créé** par un quiz, donc pas un contact importé ou saisi qui aurait repassé ensuite par un quiz).
2. Leur plus ancienne Activité `quiz_completed` (`DISTINCT ON (contact_id) … ORDER BY contact_id, created_at, id`) fournit `utm.source`, `utm.medium`, `utm.campaign`, `referrerHost`, `heardFrom` du `metadata` (lecture défensive).
3. `resolveChannel` puis `UPDATE contacts SET acquisition_channel, acquisition_campaign, is_acquisition_declared, updated_at = updated_at WHERE workspace_id = … AND id = … AND acquisition_channel IS NULL` (la date de modification n'est pas déplacée ; aucune Activité créée).
4. Sans Activité `quiz_completed` : contact laissé « Non attribué ». Un contact importé ou saisi n'est **jamais** candidat, quel que soit l'avenir.

**Idempotence** : seuls les contacts à `acquisition_channel IS NULL` sont traités et `resolveChannel` renvoie toujours un canal ;
un second passage ne trouve que les contacts hors capture et ne change rien. Compte rendu final : candidats, mis à jour, laissés « Non attribué », par workspace.

### 5. Calcul des passages à la lecture (aucun canal stocké sur les visites ni les participations)

Un « canal de passage » est calculé depuis les colonnes **déjà** présentes sur `quiz_visits` et `quiz_submissions` : aucune
donnée ajoutée, aucun lien participation -> contact (le lien reste `metadata.submissionId` de l'Activité, ADR 004 §4).
**Agrégation en deux temps** pour ne dupliquer ni la règle ni les alias en SQL :
1. SQL : `SELECT lower(btrim(utm_source)), lower(btrim(utm_medium)), lower(btrim(referrer_host)), count(*) … WHERE workspace_id = :ws AND <colonne de date> dans la période GROUP BY 1, 2, 3` (+ `utm_campaign` au lot 2), pour les visites (`created_at`), démarrages (`started_at`), terminés (`status = 'completed'`, `completed_at`) et capturés (`captured_at IS NOT NULL`, `captured_at`). Le nombre de groupes est borné par le nombre de couples distincts de valeurs brutes (une centaine au plus en pratique ; la collecte tronque chaque valeur à 100 caractères et la page publique est limitée en débit).
2. TypeScript : chaque groupe passe par `resolveObservedChannel({ …, ownHosts })` ; les comptes sont additionnés par canal.

Choix documenté : les colonnes « passage » (visites, démarrages, terminés, capturés) utilisent le canal **observé**
(`resolveObservedChannel`, sans « connu par »), car `heard_from` n'existe que sur les participations capturées : l'employer
ferait basculer une même personne de « Lien direct » à « Facebook » entre « Terminés » et « Capturés » et rendrait l'entonnoir
incohérent. Le canal **déclaré** n'intervient que dans le premier canal du contact (colonne « Nouveaux contacts », filtre, fiche),
signalé « déclaré ». Conséquence acceptée : « Capturés » d'un canal peut différer de « Nouveaux contacts » de ce canal (contacts
déjà existants, canal déclaré).

**Nouveaux contacts et Clients** (par contact) :
`SELECT acquisition_channel, count(*), count(*) FILTER (WHERE type IN ('client','student')) FROM contacts WHERE workspace_id = :ws AND created_at >= :début AND created_at < :fin GROUP BY acquisition_channel` (bornes = jours civils de Paris du sélecteur,
`startOfParisDay`). `NULL` = ligne « Non attribué ». « Clients » = Type Client ou Élève **aujourd'hui** (le type actuel, pas à la création). Conversion = clients / nouveaux contacts, « — » si 0.

**Alignement des statistiques d'un quiz** : `getQuizStats` remplace son `group by coalesce(utm_source, referrer_host, 'Lien direct')`
par la même fonction d'agrégation (même requête avec `quiz_id`), donc le bloc « Origine du trafic » a les mêmes canaux
(`traffic: { channel, label, visits, completions, captures }`). Test de cohérence : pour une même période explicite, la somme
des lignes de la page Attribution est égale à la somme des statistiques de chaque quiz du workspace.

**Coût** : à 5 000+ contacts, le décompte lit une plage d'index (`workspace_id, acquisition_channel, created_at`) puis groupe en
mémoire : quelques millisecondes. Les passages lisent les lignes du workspace via le préfixe `workspace_id` des index existants
`(workspace_id, quiz_id, date)` : pas d'index ajouté en lot 1 (chaque index alourdit les écritures de la page publique). Seuil de
réexamen : si `EXPLAIN ANALYZE` dépasse 100 ms (ordre de grandeur : 200 000 visites par workspace), ajouter
`quiz_visits (workspace_id, created_at)` et `quiz_submissions (workspace_id, started_at)`.

### 6. Filtre « Canal » de la Liste et Segments

`contactFiltersSchema` gagne `channels: facet(z.enum([...ACQUISITION_CHANNELS, "none"]))` (valeur `none` = « Non attribué », comme `tag=none` ;
constante `CONTACT_CHANNEL_NONE`). Paramètre d'URL répétable `channel`. `buildContactFilterCondition` : OU entre valeurs
(`inArray(acquisitionChannel, codes)` et/ou `isNull`), ET avec les autres facettes ; `hasActiveContactFilters` en tient compte.
Liste, export et actions groupées en profitent sans changement (même fonction). « Voir les contacts » : `/contacts?channel=<code>&from=<début>&to=<fin>` (compte identique à « Nouveaux contacts »).
**Rétrocompatibilité des Segments** : `segments.filters` est un jsonb relu par `parseStoredSegmentFilters`, qui valide chaque
clé séparément et applique le défaut (`[]`) à une clé absente **sans la compter comme invalide** ; les Segments existants se
rechargent donc sans critère « Canal », **sans migration de données**. Un code retiré plus tard serait remplacé par `[]` et compté dans `invalidCount` (comportement existant).

### 7. Sécurité, RGPD, droits

- **Aucune écriture nouvelle** hors celle de l'upsert interne (déjà sous `workspace_id` du quiz publié). Page Attribution, filtre, fiche : droit `read` (admin, éditeur, lecture seule), `getWorkspaceContext()` d'abord, Zod sur la période et le filtre, `workspaceId` jamais lu depuis l'entrée.
- Toute requête de la page et des statistiques : `workspace_id = ctx.workspaceId` dans la requête elle-même ; `select` explicite (jamais de ligne complète de contact).
- **RGPD** : aucune donnée personnelle ajoutée. Le canal est une valeur d'une liste fermée, la campagne une valeur normalisée de 100 caractères au plus provenant du lien lui-même (pas de saisie de la répondante). `heard_from` (texte libre, déjà stocké) est réduit à un code et n'est pas recopié. Les agrégats sont anonymes ; supprimer un contact supprime son canal (colonnes sur sa ligne) ; pas de cookie, pas d'identifiant persistant, aucun suivi inter-sessions.
- RLS (ADR 001, à venir) : les nouvelles colonnes sont portées par `contacts`, déjà dans le périmètre des politiques.
- **Tests d'isolation** : (1) tableau d'attribution du workspace A sans aucune ligne ni total issu de B ; (2) filtre `channel` de A ne renvoie aucun contact de B, même avec des identifiants de B ailleurs dans le filtre ; (3) fiche d'un contact de B : `NOT_FOUND` ; (4) reprise : un contact de B n'est jamais mis à jour par une exécution limitée à A ; (5) un quiz de B ne contribue pas aux « passages » de A ; (6) rôles viewer / éditeur / admin lisent tous.

## Alternatives écartées

- **Stocker le canal sur `quiz_visits` / `quiz_submissions`** : dénormalisation sur le chemin chaud de la page publique, historique non corrigé par un alias modifié, migration + reprise de plus ; le calcul à la lecture est peu coûteux et recalculable.
- **`CASE` SQL avec la table d'alias** : deux sources de vérité (SQL et TypeScript), risque de divergence entre tableau, filtre et fiche.
- **Table `contact_attributions`** : utile pour le multi-touch (hors périmètre), ici jointure et complexité sans bénéfice.
- **Reprise en SQL dans la migration** : voir §4.
- **Texte libre sans CHECK** : voir §2.
- **Réécrire les Activités `quiz_completed` anciennes** pour y ajouter `channel` : modification d'un historique ; la lecture défensive suffit.

## Conséquences

- **Une migration est nécessaire** (`0004_attribution_canaux`, additive : 3 colonnes, 2 CHECK, 1 index sur `contacts`), précédée d'aucune autre ; plan et retour arrière : spécification §9 ter. À passer par `/migrate-db` après accord de l'utilisateur. Le script de reprise vient **après** la migration, jamais avant.
- `src/db/schema/contacts.ts` et `src/db/constants.ts` sont déjà modifiés (additif, `tsc` vert) ; rien n'est généré ni appliqué.
- Écart accepté et documenté : le canal figé d'un contact ne bouge pas si un alias change, alors que le canal de ses passages (calculé) oui (PRD §3.5). Le retour arrière du **code** est distinct de celui de la base.
- Un canal ajouté plus tard demande : constante, libellé, alias, remplacement du CHECK (migration légère).
- Les futurs modules de capture (webinaire, challenge, formulaire) appelleront `upsertContactInTx` avec `acquisition` ; leurs passages rejoindront les colonnes « passage » par le même contrat de lecture.

## Points à faire valider (recommandations de l'architecte entre parenthèses)

1. **Canal observé pour l'entonnoir, déclaré seulement pour le premier canal du contact** (oui : sinon l'entonnoir se contredit).
2. **Reprise par script TypeScript, limitée aux contacts créés par un quiz** (oui : une seule règle de canal, migration réversible, aucun contact importé touché même s'il repasse plus tard).
3. **CHECK sur la liste des canaux, et `utm_medium` reconnu même sans `utm_source`** (oui aux deux : convention du projet ; ajout d'un canal = migration légère ; la précision du medium seul est une extension mineure de la règle 2 du PRD).
