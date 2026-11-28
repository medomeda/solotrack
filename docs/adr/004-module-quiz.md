# ADR 004 — Module Quiz : modèle de données, publication versionnée et écriture publique

**Statut** : Acceptée (validée par l'utilisateur le 2026-11-28 ; migration `0002_module_quiz` appliquée)
**Date** : 2026-11-28
**Complète** : ADR 001 (données, isolation), ADR 003 (jsonb validé par Zod, Activités d'étiquette). Épic 2.1.
**Référence non normative** : Leadora (projet séparé de l'utilisateur, lu sans modification).

## Contexte

L'épic 2.1 (`docs/phases/phase-2-prd.md`) introduit le premier module qui écrit dans le CRM **sans session** : une
répondante anonyme passe un quiz par un lien public et devient un contact. Il faut décider : la forme du contenu d'un
quiz, sa publication versionnée, les participations et les comptages anonymes, l'adresse publique, le profil de marque,
la traçabilité du consentement, et surtout comment appeler le service d'upsert de `POST /api/contacts` (PRD §6) sans
utilisateur connecté et sans affaiblir l'isolation multi-tenant.

État de l'existant utile : `quiz_completed` est **déjà autorisé** par `interactions_type_ck` (réservé en Phase 1) ;
`quiz` est déjà un type d'Origine (`sources_type_ck`) ; `upsertContactByEmail` attend un `WorkspaceContext`
(`userId` obligatoire) et n'est transactionnel que sur la création.

## Décision

### 1. Contenu du quiz en jsonb validé par Zod (recommandation de l'utilisateur, retenue)

`quizzes.content` (brouillon) et `quiz_versions.content` (figé) : un jsonb de forme `quizContentSchema`
(introduction, questions et réponses, profils, capture), validé par Zod **à l'écriture et à la lecture**, comme les
Segments (ADR 003). Le titre et le slug sont des colonnes (liste, unicité, nom de l'Origine). Les identifiants internes
(questions, réponses, profils) sont des UUID générés par l'application, stables d'une version à l'autre.

Raisons : le MVP n'a ni requête par réponse, ni choix multiple, ni points pondérés ; le constructeur enregistre
automatiquement un document entier ; figer une version = copier un document. Éclater en tables `questions` / `answers` /
`profiles` imposerait, pour chaque version, de copier quatre tables en gardant les correspondances d'identifiants, pour
un bénéfice nul à ce volume. Limite assumée : aucune intégrité référentielle dans le jsonb (profil → Étiquette,
réponse → profil) ; elle est vérifiée par les contrôles avant publication et revérifiée dans le workspace à la soumission.

### 2. Publication versionnée

- `quiz_versions` : une ligne par publication **qui change quelque chose** (titre ou contenu différent de la dernière
  version) ; numéro croissant par quiz ; jamais modifiée. Republier sans changement ne crée pas de version.
- Version servie par le lien public = **la plus récente** d'un quiz au statut `published`. Pas de pointeur
  `published_version_id` sur `quizzes` (il créerait une clé étrangère circulaire sans rien apporter : dépublier ne
  supprime aucune version, la dernière est toujours la version publiée).
- `quizzes.has_unpublished_changes` : vrai dès qu'un brouillon déjà publié est modifié, remis à faux à la publication.
- Cycle de vie : `draft` → `published` ; dépublier → `draft` (versions conservées : l'interface affiche « Dépublié »
  quand une version existe) ; `archived` (lecture seule, lien coupé) ; restaurer → `draft`.

### 3. Adresse publique

Slug **unique sur toute la plateforme** (`/q/[slug]`, sans workspace dans l'URL), format `^[a-z0-9]+(-[a-z0-9]+)*$`,
3 à 80 caractères. Proposé depuis le titre, avec suffixe numérique en cas de collision. **Modifiable tant que le quiz
n'a jamais été publié, figé ensuite** : le slug n'est pas versionné, le changer couperait les liens déjà partagés (et
contredirait « le lien public est inchangé tant qu'on ne republie pas »). Le message « adresse déjà prise » ne révèle
rien d'autre (ni workspace, ni titre). Un slug n'est libéré que par la suppression du quiz.

### 4. Participations et visites

- `quiz_submissions` (participation) : créée au **premier choix de réponse** (`started`), avec la version publiée à cet
  instant, la session anonyme, UTM et hôte du référent ; passe à `completed` avec le profil recalculé et
  « Comment nous avez-vous connu ? ». Une seule participation `started` par (quiz, session) : démarrage idempotent ;
  un second passage dans le même onglet après une fin crée une nouvelle participation.
- **Pas de `contact_id` sur la participation** (écart à la piste initiale, argumenté) : le lien participation → contact
  vit dans l'Activité `quiz_completed` (`metadata.submissionId`), qui disparaît avec le contact. Ainsi la participation
  reste une donnée statistique anonyme, la suppression d'un contact (droit à l'effacement) ne laisse aucun lien, et on
  évite une clé composite `ON DELETE SET NULL` sur `(workspace_id, contact_id)` que PostgreSQL ne sait pas exprimer
  sans liste de colonnes (non supportée par Drizzle). Les réponses ne sont pas stockées sur la participation : elles
  sont figées dans l'Activité ; les statistiques n'utilisent que le profil.
- `quiz_visits` : **table dédiée**, une ligne par (quiz, session), insertion `ON CONFLICT DO NOTHING`. Des colonnes
  compteurs ne permettraient ni la période, ni la répartition par origine du trafic, ni la déduplication par session.
- Session : identifiant aléatoire généré par le navigateur, conservé en `sessionStorage` (par onglet), jamais lié à la
  personne. Ni IP, ni e-mail, ni nom dans ces deux tables. Référent : **hôte seulement**.

### 5. Profil de marque : table `brand_profiles`, logo en base

Table 1-1 avec le workspace (clé primaire = `workspace_id`) : nom affiché, couleur (clé d'une des 8 teintes, CHECK),
logo. Une table plutôt que les colonnes `organization.name` / `organization.logo` de BetterAuth : la table est générée par
sa CLI (une régénération écraserait des ajouts), et le nom de marque public peut différer du nom interne du workspace.
Ligne absente : nom du workspace et teinte par défaut. La couleur est stockée comme **clé** (`bleu`), pas comme
hexadécimal : la page publique applique le jeton du thème (`--tag-bleu-dot`), conforme à `code-style.md`.

**Logo : petit fichier en base** (`bytea`, PNG / JPEG / WebP, 256 Kio au plus, type vérifié par les octets d'en-tête
côté serveur, **pas de SVG**), servi par une route en lecture (`Cache-Control`, `X-Content-Type-Options: nosniff`,
version = `logo_updated_at`). Alternatives écartées : **URL d'image** (Medo devrait héberger l'image ailleurs ; la CSP
devrait autoriser toute origine `https:` en `img-src` ; chaque visite transmettrait l'IP de la répondante à un tiers) ;
**stockage objet** (Vercel Blob, S3 : nouvelle dépendance et nouveau secret pour une seule image) ; **data URL dans une
colonne texte** (Leadora) : alourdit chaque page publique de ~350 Ko. Le `bytea` n'est jamais lu hors de sa route.

### 6. Activité, Étiquette, Origine, consentement

- **Activité `quiz_completed`** : déjà dans le CHECK, **aucune migration du CHECK** ; l'ordre de `INTERACTION_TYPES`
  ne change pas (sinon le texte du CHECK changerait). `metadata` = quiz, version, participation, profil, questions et
  réponses **telles qu'affichées** (libellés copiés), « connu par », UTM, référent, consentement. Lisible après
  modification ou suppression du quiz. Pas d'autre type d'Activité (le consentement est dans ce metadata).
- **Profil → Étiquette** : `tagId` dans le profil (jsonb). Exigé à la publication ; à la soumission, l'Étiquette est
  relue **dans le workspace** ; supprimée entre-temps : ignorée (journal `warn`), la soumission aboutit. Ajout par
  `INSERT … ON CONFLICT DO NOTHING` ; Activité `tag_added` seulement si la liaison a été créée.
- **Origine** : créée à la **première publication** (`sources`, type `quiz`, nom « Quiz : <titre> », suffixe en cas de
  collision), référencée par `quizzes.source_id` (FK composite `restrict`). Son nom n'est pas renommé ensuite.
- **Consentement versionné** : `quiz_versions.consent_version` (+1 quand le libellé change d'une publication à l'autre).
  Coché : `contacts.consent_at` / `consent_source` complétés **s'ils sont vides** (règle de l'upsert) et, dans tous les
  cas, preuve dans l'Activité : `{ given, at, textVersion, text }`. Non coché : rien sur le contact, `given: false` tracé ;
  une case non cochée ne retire jamais un consentement existant.

### 7. Écriture publique sans session (§2.8 point 3)

Le service d'upsert reste **l'unique chemin d'écriture** (PRD §6), appelé côté serveur, sans appel HTTP ni clé d'API :

- Nouveau type `ContactWriteContext = { workspaceId: string; userId: string | null }` ; `WorkspaceContext` lui est
  assignable, donc `POST /api/contacts` et l'import ne changent pas. `userId: null` = acteur système (`created_by` nul,
  comme l'import déjà prévu pour l'API externe).
- Ce contexte système n'est construit **qu'à un seul endroit** : `resolvePublishedQuiz(slug)` (`server/services/public-quiz.ts`,
  `import "server-only"`), qui lit le workspace **dans la ligne du quiz publié**. Aucune entrée client ne porte de
  workspace (schéma Zod strict) ; un slug inconnu, un brouillon, un quiz dépublié ou archivé renvoient la même 404.
- `upsertContactByEmail` est refactorisé en un cœur `upsertContactInTx(tx, ctx, data, origin)` (création par
  `INSERT … ON CONFLICT (workspace_id, email) DO NOTHING RETURNING`, puis enrichissement des champs vides) appelé dans
  une transaction, et une enveloppe inchangée pour l'API. `origin` (`"api"` par défaut, `"quiz"` ici) alimente
  `contact_created.metadata`. Une seule transaction pour : upsert du contact (première Étape, Type Prospect, Origine du
  quiz si nouveau), Étiquette du profil + `tag_added`, `quiz_completed`, consentement, passage de la participation à
  `completed` (verrouillée `FOR UPDATE`, ce qui rend la double soumission impossible).

### 8. Limitation de débit partagée en base

Table technique `public_rate_limits` (clé, début de fenêtre, compteur), fenêtre fixe mise à jour par **une seule
requête** `INSERT … ON CONFLICT DO UPDATE … RETURNING hits`. Clé = événement + quiz + **HMAC de l'IP** (aucune IP en
clair), purge des fenêtres expirées. Pas de `workspace_id` : ce n'est pas une donnée métier (comme `rate_limit` de
BetterAuth, que l'on ne réutilise pas pour ne pas dépendre de son schéma). Un compteur en mémoire a été écarté : la cible
est Vercel (plusieurs instances serverless), la limite n'y serait pas partagée — c'est la raison déjà retenue pour
BetterAuth (`storage: "database"` dans `src/lib/auth.ts`).

## Alternatives écartées

- **Tables questions / réponses / profils** : intégrité référentielle, mais copie de quatre tables par version et
  remappage d'identifiants ; aucune requête du MVP ne l'exige. Rouvrable si des statistiques par réponse arrivent.
- **Pointeur `published_version_id`** : clé circulaire quiz ↔ version, redondant avec « dernière version ».
- **`contact_id` sur la participation** : voir §4.
- **Visites dans la table des participations** (statut `visited`) : un second passage dans la même session compterait une
  seconde visite ; la version serait liée à la visite et non au démarrage.
- **Appel HTTP à `POST /api/contacts` avec clé d'API** : secret à gérer, latence, et un second mode d'authentification
  sur la route du contrat, pour un appel qui reste dans le même processus.
- **Slug unique par workspace** : l'URL devrait porter le workspace (`/q/<workspace>/<slug>`), qui deviendrait public.
- **Compteur en mémoire** (§8), **logo par URL ou stockage objet** (§5).

## Conséquences

- Cinq tables nouvelles, toutes avec `workspace_id` et clés composites, plus une table technique ; migration
  purement additive. Le CHECK des Activités et celui des Origines ne changent pas.
- `quizContentSchema` devient un contrat : toute évolution reste rétrocompatible (champs avec défaut), les versions
  anciennes étant relues avec lui ; un champ `schemaVersion` permet une conversion à la lecture si besoin.
- `upsertContactByEmail` est modifié (transaction, `ContactWriteContext`, `origin`) : ses tests d'intégration et ceux de
  `POST /api/contacts` doivent rester verts sans changement de comportement observable.
- Première écriture sans session : la route publique devient une surface d'attaque (spam, énumération de slugs) traitée
  par la spécification technique §6 ; RLS (ADR 001) devra prévoir ce contexte système quand il sera introduit.
- Supprimer un quiz supprime versions, visites et participations (cascade) ; contacts, Étiquettes, Origine et Activités
  sont conservés (aucune clé de l'Activité vers le quiz).

## Plan de migration

Voir `docs/phases/phase-2-spec-technique.md` §9 (opérations, risques, retour arrière, vérifications), à exécuter via
`/migrate-db` après validation de cet ADR.
